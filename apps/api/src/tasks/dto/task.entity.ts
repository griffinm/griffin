import { TaskPriority, TaskStatus } from '@prisma/client';
import { Exclude, Expose, instanceToPlain, Type } from 'class-transformer';
import {
  IsString,
  IsNotEmpty,
  IsDateString,
  IsOptional,
  ValidateIf,
  IsEnum,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { TagEntity } from '../../tag/entities/tag.entity';

@Exclude()
export class TaskStatusHistoryEntity {
  @Expose()
  id: string;

  @Expose()
  taskId: string;

  @Expose()
  @IsEnum(TaskStatus)
  status: TaskStatus;

  @Expose()
  @IsDateString()
  changedAt: Date;
}

@Exclude()
export class TaskEntity {
  @IsString()
  @IsNotEmpty()
  @Expose()
  id: string;

  @IsString()
  @IsNotEmpty()
  @Expose()
  userId: string;

  @IsString()
  @IsNotEmpty()
  @Expose()
  title: string;

  /**
   * The task's description is a first-class Note, joined by `Note.taskId`. The
   * id is what the editor mounts against; the preview is the one-line excerpt
   * list rows render. The body itself is fetched through `GET /notes/:id`, so it
   * never rides along on a task list.
   *
   * Both are flattened from the joined note by `TasksService.withDescription` —
   * not by a `@Transform`, which would never fire through this class's
   * `instanceToPlain` constructor.
   */
  @IsString()
  @IsOptional()
  @Expose()
  descriptionNoteId?: string | null;

  @IsString()
  @IsOptional()
  @Expose()
  descriptionPreview?: string | null;

  @IsDateString()
  @IsOptional()
  @Expose()
  dueDate?: Date;

  @ValidateIf(o => o.completedAt)
  @IsDateString()
  @IsOptional()
  @Expose()
  completedAt?: Date | null;

  @IsDateString()
  @Expose()
  createdAt: Date;

  @IsDateString()
  @Expose()
  updatedAt: Date;

  @IsDateString()
  @IsOptional()
  @Exclude()
  deletedAt?: Date;

  @IsString()
  @IsOptional()
  @Expose()
  noteId?: string;

  @IsEnum(TaskPriority)
  @IsOptional()
  @Expose()
  priority: TaskPriority;

  @IsEnum(TaskStatus)
  @IsOptional()
  @Expose()
  status: TaskStatus;

  @IsDateString()
  @IsOptional()
  @Expose()
  statusChangedAt?: Date;

  @IsArray()
  @IsOptional()
  @Expose()
  @ValidateNested({ each: true })
  @Type(() => TaskStatusHistoryEntity)
  statusHistory?: TaskStatusHistoryEntity[];

  @IsArray()
  @IsOptional()
  @Expose()
  @Type(() => TagEntity)
  tags?: TagEntity[];

  constructor(partial: Partial<TaskEntity>) {
    Object.assign(this, instanceToPlain(partial));
  }
}
