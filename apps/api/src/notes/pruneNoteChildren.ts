import { Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Soft-delete every row a note owns.
 *
 * The four `associate*` helpers prune rows *not present in the note's HTML*, and
 * three of them additionally scope on `note: { deletedAt: null }` — so once a
 * note is a tombstone they can never touch its children again. That is exactly
 * how §2.14's six orphan questions came to haunt the dashboard with no reachable
 * note.
 *
 * This is the delete-time counterpart: no HTML parsing, no grace window, no
 * live-note scope. Call it *before* stamping `deletedAt` on the note is not
 * required — it does not read the note row at all — but it must be called, or
 * the children outlive their parent.
 *
 * Note `Task` is pruned by `noteId` (the note a task was created *inside*), which
 * is a different column from `Note.taskId` (the note that IS a task's
 * description). A task's own description note can therefore never prune the task
 * that owns it.
 */
export async function pruneNoteChildren(
  noteId: string,
  userId: string,
  prisma: PrismaService,
  logger: Logger,
) {
  const deletedAt = new Date();
  const where = { noteId, deletedAt: null };

  const [questions, tasks, dropdownInstances, dataTables] = await Promise.all([
    prisma.question.updateMany({ where: { ...where, userId }, data: { deletedAt } }),
    prisma.task.updateMany({ where: { ...where, userId }, data: { deletedAt } }),
    prisma.dropdownInstance.updateMany({ where, data: { deletedAt } }),
    prisma.dataTable.updateMany({ where: { ...where, userId }, data: { deletedAt } }),
  ]);

  logger.debug(
    `Pruned children of note ${noteId.substring(0, 7)}: ` +
      `${questions.count} questions, ${tasks.count} tasks, ` +
      `${dropdownInstances.count} dropdown instances, ${dataTables.count} data tables`,
  );

  return {
    questions: questions.count,
    tasks: tasks.count,
    dropdownInstances: dropdownInstances.count,
    dataTables: dataTables.count,
  };
}
