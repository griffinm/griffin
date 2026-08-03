import { Note, Prisma, Task } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildNotePreview } from '../notes/buildNotePreview';

/**
 * A task's description is a first-class Note, joined by `Note.taskId`.
 *
 * The FK deliberately lives on the *note* side: every note listing hides these
 * with a plain `taskId: null` column check instead of a subquery, and
 * `associateTasks` — which prunes on `Task.noteId` — can never see them, so
 * autosaving a description can never soft-delete the task that owns it.
 */

/** What task reads return for their description note. Never includes `content`:
 *  list rows only need the one-line excerpt, and the editor fetches the note
 *  itself through the ordinary `GET /notes/:id`. */
export const descriptionNoteSelect = {
  id: true,
  preview: true,
} satisfies Prisma.NoteSelect;

/** Indexing additionally needs the body text. */
export const descriptionNoteIndexSelect = {
  id: true,
  preview: true,
  content: true,
} satisfies Prisma.NoteSelect;

/**
 * Where a description note lives.
 *
 * `Note.notebookId` is non-null and notes carry no `userId` — ownership derives
 * through `notebook.userId` — so even an invisible note needs a home notebook.
 * Mirrors the fallback `llm.service`'s `create_note` uses, with one addition:
 * users can exist with no notebook at all (5 of 8 in the live corpus), and task
 * creation must not fail for them.
 */
export async function resolveDescriptionNotebookId(
  userId: string,
  prisma: PrismaService,
): Promise<string> {
  const notebooks = await prisma.notebook.findMany({
    where: { userId, deletedAt: null, parentId: null },
    orderBy: { createdAt: 'asc' },
  });

  const existing = notebooks.find((nb) => nb.isDefault) ?? notebooks[0];
  if (existing) return existing.id;

  const created = await prisma.notebook.create({
    data: { userId, title: 'Misc Notes', isDefault: true },
  });
  return created.id;
}

/**
 * Create the description note for a task that does not have one yet.
 *
 * Deliberately does *not* call `applyNotebookDefaultTags`: inheriting the home
 * notebook's default tags would drag description notes into every tag listing,
 * which is the one place `taskId: null` filtering would then have to undo.
 */
export async function createDescriptionNote(
  task: Pick<Task, 'id' | 'title' | 'userId'>,
  prisma: PrismaService,
  content: string | null = null,
): Promise<Note> {
  const notebookId = await resolveDescriptionNotebookId(task.userId, prisma);

  return prisma.note.create({
    data: {
      taskId: task.id,
      notebookId,
      title: task.title,
      content,
      preview: buildNotePreview(content),
    },
  });
}
