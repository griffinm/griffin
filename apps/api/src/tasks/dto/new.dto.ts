import { PickType } from '@nestjs/mapped-types';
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
) {}
