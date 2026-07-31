import { createHash } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { config } from 'dotenv';
import { parse } from 'node-html-parser';
import { buildNotePreview } from '../notes/buildNotePreview';
import {
  maskAnswers,
  prunerVisibleIds,
  rewriteQuestionAnswers,
  type AnswerPatch,
} from '../notes/rewriteQuestionAnswers';

// Load environment variables (.env.local takes precedence, .env fills the rest)
config({ path: '.env.local' });
config();

/**
 * Repair for U-2 — put answers that exist only in the DB back into note HTML.
 *
 * `Question/Component.tsx` renders from node attributes and never reads its
 * row. Answering from the Questions page writes only the row, so the note keeps
 * `questionanswer=""` — and the next in-editor Save PATCHes that empty string
 * over the real answer, unrecoverably.
 *
 * NOT a throwaway migration. The component bug is unfixed, so divergence
 * reopens the moment an answer is submitted from the Questions page. Keep this
 * script and re-run it before any change that re-saves notes (T1-3 … T1-7).
 *
 *   npm run repair-question-answers                 # dry run, all notes
 *   npm run repair-question-answers -- --note <id>  # dry run, one note
 *   npm run repair-question-answers -- --apply      # write
 *
 * Run it with the app closed: nothing does optimistic concurrency on save, so a
 * stale tab's 500ms autosave would PUT pre-repair HTML back over the repair.
 */

interface Options {
  apply: boolean;
  noteId?: string;
  limit?: number;
}

const parseArgs = (argv: string[]): Options => {
  const at = (flag: string) => {
    const i = argv.indexOf(flag);
    return i === -1 ? undefined : argv[i + 1];
  };
  const limit = at('--limit');
  return {
    apply: argv.includes('--apply'),
    noteId: at('--note'),
    limit: limit ? Number(limit) : undefined,
  };
};

const md5 = (text: string) => createHash('md5').update(text).digest('hex');

const context = (text: string, index: number, radius = 40) =>
  JSON.stringify(
    text.slice(Math.max(0, index - radius), index + radius),
  );

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  const prisma = new PrismaClient();

  console.log(
    options.apply
      ? '── APPLYING repairs ──'
      : '── DRY RUN (pass --apply to write) ──',
  );

  try {
    // Answers that live in the DB but not in the note HTML. The `questionanswer=""`
    // match is safe against entity encoding: no encoding produces an empty string
    // from a non-empty answer.
    const candidates = await prisma.question.findMany({
      where: {
        deletedAt: null,
        answer: { not: null },
        ...(options.noteId ? { noteId: options.noteId } : {}),
      },
      select: { id: true, answer: true, noteId: true },
    });

    const patchesByNote = new Map<string, AnswerPatch[]>();
    for (const question of candidates) {
      if (!question.answer) continue;
      const list = patchesByNote.get(question.noteId) ?? [];
      list.push({ questionId: question.id, answer: question.answer });
      patchesByNote.set(question.noteId, list);
    }

    let entries = [...patchesByNote.entries()];
    if (options.limit) entries = entries.slice(0, options.limit);

    let notesChanged = 0;
    let answersApplied = 0;
    let notesFailed = 0;
    const skipCounts = new Map<string, number>();

    for (const [noteId, patches] of entries) {
      const note = await prisma.note.findUnique({
        where: { id: noteId },
        select: { id: true, title: true, content: true, version: true },
      });
      if (!note?.content) continue;

      const original = note.content;
      const result = rewriteQuestionAnswers(original, patches);

      for (const skip of result.skipped) {
        skipCounts.set(skip.reason, (skipCounts.get(skip.reason) ?? 0) + 1);
        // 'already-populated' is the steady state, not a problem worth printing.
        if (skip.reason !== 'already-populated') {
          console.warn(`  SKIP ${skip.questionId.substring(0, 8)} — ${skip.reason}`);
        }
      }

      if (result.applied.length === 0) continue;

      const next = result.content;

      // Refuse to write unless the change is provably confined to the answer
      // values we intended to set.
      const expectedDelta = result.applied.reduce((sum, a) => sum + a.byteDelta, 0);
      const assertions: [string, boolean][] = [
        ['nothing outside questionanswer values changed', maskAnswers(original) === maskAnswers(next)],
        ['question count unchanged', parse(original).querySelectorAll('question').length === parse(next).querySelectorAll('question').length],
        ['pruner sees the same ids in the same order', prunerVisibleIds(original).join(',') === prunerVisibleIds(next).join(',')],
        ['byte delta is exactly the inserted answers', next.length - original.length === expectedDelta],
        ['each answer reads back unchanged', result.applied.every((a) => {
          const el = parse(next).querySelector(`question[questionid="${a.questionId}"]`);
          const written = patches.find((p) => p.questionId === a.questionId);
          return !!written && el?.getAttribute('questionanswer') === written.answer;
        })],
      ];

      const failure = assertions.find(([, ok]) => !ok);
      if (failure) {
        notesFailed++;
        console.error(`  FAIL ${noteId.substring(0, 8)} "${note.title}" — assertion: ${failure[0]}`);
        continue;
      }

      notesChanged++;
      answersApplied += result.applied.length;

      console.log(
        `\n${options.apply ? 'WRITE' : 'would write'} ${noteId.substring(0, 8)} "${note.title}" ` +
          `(v${note.version} → v${note.version + 1}, ${result.applied.length} answer(s), ${expectedDelta >= 0 ? '+' : ''}${expectedDelta} bytes)`,
      );
      console.log(`  md5 ${md5(original)} → ${md5(next)}`);
      for (const a of result.applied) {
        const i = next.indexOf(`questionid="${a.questionId}"`);
        console.log(`    ${a.questionId.substring(0, 8)}: …${context(next, i)}…`);
      }

      if (!options.apply) continue;

      // $executeRaw, never prisma.note.update: `notes` has no trigger and no
      // column default on updated_at, so Prisma's @updatedAt is its only writer.
      // A repair must not look like an edit — updated_at drives recentNotes'
      // ordering and every "N days ago" on every card.
      //
      // `AND content = ${original}` is optimistic concurrency: if anything wrote
      // between our read and this statement, 0 rows change and we report it.
      const rows = await prisma.$executeRaw`
        UPDATE notes
           SET content = ${next},
               preview = ${buildNotePreview(next)},
               version = version + 1
         WHERE id = ${noteId}
           AND content = ${original}
      `;
      if (rows !== 1) {
        notesFailed++;
        console.error(`  FAIL ${noteId.substring(0, 8)} — content changed under us, skipped`);
      }
    }

    console.log(`\n── ${options.apply ? 'Applied' : 'Would apply'} ──`);
    console.log(`  notes:   ${notesChanged}`);
    console.log(`  answers: ${answersApplied}`);
    if (notesFailed) console.log(`  FAILED:  ${notesFailed}`);
    for (const [reason, count] of skipCounts) {
      console.log(`  skipped (${reason}): ${count}`);
    }

    if (notesFailed) throw new Error(`${notesFailed} note(s) failed`);
  } finally {
    await prisma.$disconnect();
  }
};

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('Repair failed:', error);
      process.exit(1);
    });
}

export default main;
