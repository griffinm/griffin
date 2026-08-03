import { PrismaClient } from "@prisma/client";
import { config } from "dotenv";
import { buildNotePreview } from "../notes/buildNotePreview";
import { plainTextToHtml } from "../common/html";

// Load environment variables (.env.local takes precedence, .env fills the rest)
config({ path: '.env.local' });
config();

/**
 * Give every task a description note.
 *
 * A task's description used to be a `String?` column edited by a TipTap editor
 * that was mounted with no `noteId` — so 180 of 1,079 descriptions already held
 * TipTap HTML, another 158 held plain text from the older `<task>` node's
 * `<Textarea>`, and none of them could hold an image, a data table, a dropdown
 * or a question. This moves all of it onto `Note`, joined by `Note.taskId`.
 *
 *   npm run backfill-task-description-notes             # dry run
 *   npm run backfill-task-description-notes -- --apply  # write
 *
 * Idempotent: a task that already has a description note is skipped, so a
 * partial run can simply be re-run.
 *
 * Note this only ever INSERTs into `notes` — the FK lives on the note side, so
 * no `tasks` row and no existing `notes` row is touched. That sidesteps the trap
 * `backfill-note-previews.ts:19-24` documents: `updated_at` has no column
 * default, so Prisma's `@updatedAt` is its only writer and any plain update here
 * would stamp `now()` across the corpus and destroy every recency ordering.
 * `createdAt`/`updatedAt` on the new notes are copied from their task so the
 * note's own timestamps stay honest.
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

/** Does this description already carry markup the editor wrote? */
const looksLikeHtml = (text: string): boolean => /<[a-zA-Z]+[^>]*>/.test(text);

/**
 * The content a task's description note should hold.
 *
 * HTML passes through untouched — it is already what the editor round-trips.
 * Plain text is escaped and split into paragraphs, which is how a `<Textarea>`
 * displayed it and therefore how its author meant it.
 */
export const descriptionToNoteContent = (
  description: string | null,
): string | null => {
  if (!description || description.trim() === '') return null;
  return looksLikeHtml(description) ? description : plainTextToHtml(description);
};

/**
 * Where a task's description note lives.
 *
 * Notes carry no `userId` — ownership derives through `notebook.userId` — so
 * even a note hidden from every listing needs a home notebook. Mirrors
 * `resolveDescriptionNotebookId` in the API, including the create-if-missing
 * fallback, but reads through a plain PrismaClient.
 */
const resolveNotebookId = async (
  userId: string,
  prisma: PrismaClient,
  cache: Map<string, string>,
): Promise<string> => {
  const cached = cache.get(userId);
  if (cached) return cached;

  const notebooks = await prisma.notebook.findMany({
    where: { userId, deletedAt: null, parentId: null },
    orderBy: { createdAt: 'asc' },
  });

  const existing = notebooks.find((nb) => nb.isDefault) ?? notebooks[0];
  const id =
    existing?.id ??
    (await prisma.notebook.create({
      data: { userId, title: 'Misc Notes', isDefault: true },
    })).id;

  cache.set(userId, id);
  return id;
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  const prisma = new PrismaClient();

  console.log(
    options.apply
      ? '── APPLYING task description note backfill ──'
      : '── DRY RUN (pass --apply to write) ──',
  );

  try {
    // Soft-deleted tasks included: a task restored later should still have its
    // description, and the note is hidden either way.
    const tasks = await prisma.task.findMany({
      where: { descriptionNote: { is: null } },
      select: {
        id: true,
        title: true,
        userId: true,
        description: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'asc' },
      ...(options.limit ? { take: options.limit } : {}),
    });

    const total = await prisma.task.count();
    console.log(`${tasks.length} of ${total} tasks have no description note yet`);

    const notebookCache = new Map<string, string>();
    let withContent = 0;
    let empty = 0;
    let converted = 0;
    let written = 0;
    let failed = 0;
    let shown = 0;

    for (const task of tasks) {
      const raw = task.description;
      const content = descriptionToNoteContent(raw);

      if (content === null) {
        empty++;
      } else {
        withContent++;
        if (raw && !looksLikeHtml(raw)) {
          converted++;
          if (shown < 10) {
            shown++;
            console.log(
              `  ${task.id.substring(0, 8)} "${task.title}" — plain text → HTML`,
            );
            console.log(`      ${content.slice(0, 140)}`);
          }
        }
      }

      if (!options.apply) continue;

      try {
        const notebookId = await resolveNotebookId(task.userId, prisma, notebookCache);
        await prisma.note.create({
          data: {
            taskId: task.id,
            notebookId,
            title: task.title,
            content,
            preview: buildNotePreview(content),
            createdAt: task.createdAt,
            updatedAt: task.updatedAt,
          },
        });
        written++;
        if (written % 200 === 0) console.log(`  … ${written} written`);
      } catch (error) {
        failed++;
        console.error(`  FAILED ${task.id}:`, error);
      }
    }

    console.log(`\n── ${options.apply ? 'Applied' : 'Would apply'} ──`);
    console.log(`  tasks needing a note: ${tasks.length}`);
    console.log(`  with content:         ${withContent}  (${converted} converted from plain text)`);
    console.log(`  empty:                ${empty}`);
    if (options.apply) console.log(`  notes written:        ${written}`);
    if (failed) console.log(`  FAILED:               ${failed}`);

    if (failed) throw new Error(`${failed} task(s) failed`);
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
