import { PrismaClient } from "@prisma/client";
import { config } from "dotenv";
import { buildNotePreview } from "../notes/buildNotePreview";

// Load environment variables (.env.local takes precedence, .env fills the rest)
config({ path: '.env.local' });
config();

/**
 * Recompute `preview` for every note.
 *
 * `preview` is only ever written by NoteService.create/update, and 757 of 814
 * live notes have never been re-saved since that shipped — so the note-card
 * path across every notebook renders blank. This makes the whole corpus satisfy
 * one invariant: `preview === buildNotePreview(content)`.
 *
 *   npm run backfill-note-previews             # dry run
 *   npm run backfill-note-previews -- --apply  # write
 *
 * ⚠️ Writes with $executeRaw, never prisma.note.update. `notes` has no trigger
 * and no column default on updated_at, so Prisma's @updatedAt is its only
 * writer — a plain update here would stamp updated_at = now() on all 814 notes,
 * destroying the recency ordering behind recentNotes, the notebook grid, and
 * every "N days ago" on every card. That is not recoverable from inside the app.
 */

interface Options {
  apply: boolean;
  limit?: number;
}

const parseArgs = (argv: string[]): Options => {
  const i = argv.indexOf('--limit');
  return {
    apply: argv.includes('--apply'),
    limit: i === -1 ? undefined : Number(argv[i + 1]),
  };
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  const prisma = new PrismaClient();

  console.log(
    options.apply
      ? '── APPLYING preview backfill ──'
      : '── DRY RUN (pass --apply to write) ──',
  );

  try {
    // No where clause: soft-deleted notes included too, so the invariant holds
    // for every row and a note restored later already has a correct preview.
    const notes = await prisma.note.findMany({
      select: { id: true, title: true, content: true, preview: true },
      ...(options.limit ? { take: options.limit } : {}),
    });

    console.log(`Scanning ${notes.length} notes`);

    let changed = 0;
    let written = 0;
    let unchanged = 0;
    let failed = 0;
    let largest = 0;

    for (const note of notes) {
      const next = buildNotePreview(note.content);

      // Writing only real differences keeps re-runs a no-op and the log honest.
      if (next === note.preview) {
        unchanged++;
        continue;
      }
      changed++;
      largest = Math.max(largest, next?.length ?? 0);

      if (changed <= 15) {
        console.log(
          `  ${note.id.substring(0, 8)} "${note.title ?? '(untitled)'}": ` +
            `${note.preview?.length ?? 'null'} → ${next?.length ?? 'null'} bytes`,
        );
        if (next) console.log(`      ${next.slice(0, 120).replace(/\n/g, ' ')}`);
      }

      if (!options.apply) continue;

      try {
        await prisma.$executeRaw`UPDATE notes SET preview = ${next} WHERE id = ${note.id}`;
        written++;
        if (written % 200 === 0) console.log(`  … ${written} written`);
      } catch (error) {
        failed++;
        console.error(`  FAILED ${note.id}:`, error);
      }
    }

    if (changed > 15) console.log(`  … and ${changed - 15} more`);

    console.log(`\n── ${options.apply ? 'Applied' : 'Would apply'} ──`);
    console.log(`  scanned:   ${notes.length}`);
    console.log(`  changed:   ${changed}`);
    console.log(`  unchanged: ${unchanged}`);
    if (options.apply) console.log(`  written:   ${written}`);
    if (failed) console.log(`  FAILED:    ${failed}`);
    console.log(`  largest new preview: ${largest} bytes`);

    if (failed) throw new Error(`${failed} note(s) failed`);
  } finally {
    await prisma.$disconnect();
  }
};

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('Backfill script failed:', error);
      process.exit(1);
    });
}

export default main;
