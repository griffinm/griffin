import { PickType } from '@nestjs/mapped-types';
import { IsOptional, IsString } from 'class-validator';
import { TaskEntity } from './task.entity';

export class NewTaskDto extends PickType(
  TaskEntity,
  // No `description`: a task's description is a Note now, created alongside the
  // task and edited through `PATCH /notes/:id`.
  [
    'title',
    'dueDate',
    'noteId',
    'priority',
    'status',
  ] as const,
) {
  /**
   * The opening body of the description note, as TipTap HTML.
   *
   * Create-only, and declared here rather than picked from `TaskEntity` because
   * `TaskEntity` is the *response* shape: it carries `descriptionNoteId` and
   * `descriptionPreview`, deliberately never a body.
   *
   * The name matters. `TasksService.create` spreads this DTO into
   * `prisma.task.create`, and `Task.description` still exists as a deprecated
   * column — so a field called `description` would quietly write that dead
   * column instead of the note. `create` destructures this one out before the
   * spread; do not rename it for symmetry with anything.
   *
   * Without this property the global `ValidationPipe` (`whitelist: true`) would
   * strip it from the body silently, which is what made a description
   * unsendable at create time in the first place.
   */
  @IsString()
  @IsOptional()
  descriptionHtml?: string;
}
