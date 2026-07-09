import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsArray,
} from 'class-validator';
import { Exclude, Expose, Type } from 'class-transformer';
import { TagEntity } from '../../tag/entities/tag.entity';

@Exclude()
export class NoteEntity {
  @IsString()
  @IsNotEmpty()
  @Expose()
  id: string;

  @IsString()
  @IsOptional()
  @Expose()
  title?: string;

  @IsString()
  @IsOptional()
  @Expose()
  content?: string;

  @IsString()
  @IsOptional()
  @Expose()
  preview?: string;

  @IsString()
  @IsOptional()
  @Expose()
  notebookId?: string;

  @IsInt()
  @IsOptional()
  @Expose()
  version?: number;

  @IsDateString()
  @IsOptional()
  @Expose()
  createdAt?: Date;

  @IsDateString()
  @IsOptional()
  @Expose()
  updatedAt?: Date;

  @IsDateString()
  @IsOptional()
  @Expose()
  pinnedAt?: Date | null;

  // Present when the note is publicly shared; the token is the public URL slug.
  // Returned to the owner so the editor can show share state / build the link.
  @IsString()
  @IsOptional()
  @Expose()
  shareToken?: string | null;

  @IsArray()
  @IsOptional()
  @Expose()
  @Type(() => TagEntity)
  tags?: TagEntity[];
}
