import type { Prisma, Note, Task, Tag, Question } from '@prisma/client';
import { escapeHtml } from '../common/html';
import { extractNoteText } from '../notes/extractNoteText';

/**
 * The single definition of what goes into the search index and what it looks
 * like once it's there.
 *
 * Both halves used to be duplicated across three places that had drifted:
 * `SearchService.addNote`, `SearchService.addObject`, and
 * `scripts/refresh-typesense.ts`. `addObject` indexed raw TipTap HTML, the
 * other two ran a regex chain, and only the script filtered soft-deleted rows.
 * Import from here rather than re-deriving, so the next drift is impossible.
 */

// ── Row selection ──────────────────────────────────────────────────────────
//
// Soft-deleted rows were being indexed: notes 900 indexed vs 814 live, tasks
// 1080 vs 1013, tags 52 vs 31.
//
// NOTE: the note filter is deliberately on the note ONLY, never
// `notebook: { deletedAt: null }`. 158 live notes (19%) sit in soft-deleted
// notebooks; they are invisible to every list endpoint, so search is the only
// way to reach them. Filtering on the notebook would strand them.

// `taskId: null` keeps task-description notes out of the notes collection. They
// are notes in every other respect, but they belong to a task and must surface
// as that task — see buildTaskDocument, which indexes their text under the
// task's `description`. This constant is shared by both rebuild paths
// (SearchService.rebuildIndex and scripts/refresh-typesense.ts), so they cannot
// disagree; the incremental path is guarded separately in SearchService.addNote.
export const noteIndexWhere: Prisma.NoteWhereInput = { deletedAt: null, taskId: null };
export const noteIndexInclude = {
  notebook: { select: { userId: true } },
} satisfies Prisma.NoteInclude;

export const taskIndexWhere: Prisma.TaskWhereInput = { deletedAt: null };
export const taskIndexInclude = {
  descriptionNote: { select: { content: true } },
} satisfies Prisma.TaskInclude;
export const tagIndexWhere: Prisma.TagWhereInput = { deletedAt: null };
export const questionIndexWhere: Prisma.QuestionWhereInput = {
  deletedAt: null,
  note: { deletedAt: null },
};

// ── Document shapes ────────────────────────────────────────────────────────

export interface NoteDocument {
  id: string;
  title: string;
  content: string;
  userId: string;
  notebookId: string;
}

/**
 * Typesense returns highlight snippets as the raw *stored* text with `<mark>`
 * injected, and three UI sites render that with `dangerouslySetInnerHTML`
 * (`Search.tsx`, `ChatDrawer/NoteMentionList.tsx`, `ChatDrawer/ChatNoteCard.tsx`).
 *
 * The old regex chain happened to leave entities encoded. A real parser decodes
 * them, so without this the index would carry raw `<` into those sites for the
 * first time. Escaping here keeps the stored encoding exactly as it is today —
 * the only change is the 226k recovered characters.
 *
 * Move this to the render boundary once those three sites are hardened.
 */
const escapeIndexText = escapeHtml;

export function buildNoteDocument(
  note: Pick<Note, 'id' | 'title' | 'content' | 'notebookId'>,
  userId: string,
): NoteDocument {
  return {
    id: note.id,
    // Prisma's `Note.title` is nullable but `noteSchema` declares the field
    // required. 0 of 894 rows are null today; coerce rather than widen the
    // schema, which would change query_by/highlight semantics.
    title: note.title ?? '',
    content: escapeIndexText(extractNoteText(note.content)),
    userId,
    notebookId: note.notebookId,
  };
}

/**
 * A note earns a document only if it has searchable text.
 *
 * Replaces the raw-string check (`content === '' || '<p></p>'`) and the
 * separate "remove all empty notes" sweep that used to run after a rebuild.
 * Strictly better than both: emptying a note previously left its stale document
 * in the index forever, because the skip never deleted anything.
 */
export function isNoteIndexable(doc: NoteDocument): boolean {
  return doc.title.trim() !== '' || doc.content.trim() !== '';
}

export interface TaskDocument {
  id: string;
  title: string;
  description: string;
  userId: string;
  status: string;
  priority: string;
  dueDate?: number;
}

/**
 * A task carrying the note that holds its description. Callers must include it
 * (`taskIndexInclude`) — a task fetched without it indexes an empty description,
 * which reads as "this task has no body" rather than as a bug.
 */
export type TaskWithDescription = Task & {
  descriptionNote?: { content: string | null } | null;
};

export function buildTaskDocument(task: TaskWithDescription, userId: string): TaskDocument {
  return {
    id: task.id,
    title: task.title ?? '',
    // The description is a first-class note now, so it arrives as TipTap HTML
    // and goes through the same extract-then-escape path the notes collection
    // uses. Typesense stores plain text either way.
    description: escapeIndexText(extractNoteText(task.descriptionNote?.content)),
    userId,
    status: task.status,
    priority: task.priority,
    // Only include dueDate when it exists — the schema field is optional.
    ...(task.dueDate
      ? { dueDate: Math.floor(task.dueDate.getTime() / 1000) }
      : {}),
  };
}

export interface TagDocument {
  id: string;
  name: string;
  userId: string;
}

export function buildTagDocument(tag: Tag, userId: string): TagDocument {
  return { id: tag.id, name: tag.name, userId };
}

export interface QuestionDocument {
  id: string;
  question: string;
  answer: string;
  userId: string;
  noteId: string;
}

export function buildQuestionDocument(
  question: Question,
  userId: string,
): QuestionDocument {
  return {
    id: question.id,
    question: question.question,
    answer: question.answer || '',
    userId,
    noteId: question.noteId,
  };
}
