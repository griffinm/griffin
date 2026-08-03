import { Tag } from './tag';

export interface TaskStatusHistory {
  id: string;
  taskId: string;
  status: TaskStatus;
  changedAt: Date;
}

export interface Task {
  id: string;
  userId: string;
  title: string;
  /**
   * The description is a first-class Note now. `descriptionNoteId` is what the
   * editor mounts against; `descriptionPreview` is the one-line excerpt list
   * rows render. The body is fetched separately via `useNote`.
   */
  descriptionNoteId?: string | null;
  descriptionPreview?: string | null;
  dueDate?: Date;
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  noteId?: string;
  priority: TaskPriority;
  status: TaskStatus;
  statusHistory?: TaskStatusHistory[];
  tags?: Tag[];
}

export enum TaskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH'
}

export enum TaskStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED'
}

export enum SortBy {
  DUE_DATE = 'dueDate',
  CREATED_AT = 'createdAt',
  COMPLETED_AT = 'completedAt',
}

export enum SortOrder {
  ASC = 'asc',
  DESC = 'desc',
}

export interface TaskFilters {
  status?: TaskStatus | string; // Can be a single status or comma-separated list
  page?: number;
  resultsPerPage?: number;
  sortBy?: SortBy;
  sortOrder?: SortOrder;
  search?: string;
  priority?: TaskPriority;
  startDate?: string;
  endDate?: string;
  tags?: string; // Comma-separated tag IDs
}

export interface PagedTaskList {
  page: number;
  resultsPerPage: number;
  totalPages: number;
  totalRecords: number;
  data: Task[];
}
