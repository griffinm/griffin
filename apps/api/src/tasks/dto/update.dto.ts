import { TaskPriority, TaskStatus } from '@prisma/client';
import { 
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';

export class UpdateTaskDto {
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  title?: string;

  // No `description`: it lives on the joined note and is edited through
  // `PATCH /notes/:id`. Note the global ValidationPipe runs with
  // `whitelist: true`, so a client still sending one has it silently stripped
  // rather than rejected — the type change is what catches callers.

  @IsDateString()
  @IsOptional()
  dueDate?: Date;

  @ValidateIf(o => o.completedAt)
  @IsDateString()
  @IsOptional()
  completedAt?: Date | null;

  @IsDateString()
  @IsOptional()
  deletedAt?: Date;

  @IsEnum(TaskPriority)
  @IsOptional()
  priority?: TaskPriority;

  @IsEnum(TaskStatus)
  @IsOptional()
  status?: TaskStatus;
}
