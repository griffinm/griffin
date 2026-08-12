import { baseClient } from "./baseClient";
import { Task, PagedTaskList, TaskFilters } from "@/types/task";
import { Tag } from "@/types/tag";

export const fetchTasks = async (filters?: TaskFilters): Promise<PagedTaskList> => {
  const params = new URLSearchParams();
  
  if (filters) {
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        params.append(key, value.toString());
      }
    });
  }
  
  const queryString = params.toString();
  const url = queryString ? `/tasks?${queryString}` : '/tasks';
  
  const response = await baseClient.get<PagedTaskList>(url);
  return response.data;
};

export const fetchTaskById = async (id: string): Promise<Task> => {
  const response = await baseClient.get<Task>(`/tasks/${id}`);
  return response.data;
};

export const updateTaskStatus = async (id: string, status: string): Promise<Task> => {
  const response = await baseClient.patch<Task>(`/tasks/${id}`, { status });
  return response.data;
};

/**
 * No `description`: a task's description is a Note, edited through
 * `PATCH /notes/:id`. Sending one here would be silently dropped by the API's
 * `whitelist: true` ValidationPipe rather than rejected, so its absence from
 * this type is the only thing stopping a status-only write from blanking a
 * description.
 */
export interface CreateOrUpdateTaskData {
  title: string;
  dueDate?: Date;
  priority: string;
  status?: string;
}

/**
 * Create carries one field update cannot: the description's opening body.
 *
 * A new task has no note yet, so there is nothing to `PATCH /notes/:id` — the
 * API writes this into the note it creates alongside the task. It stays off
 * `CreateOrUpdateTaskData` on purpose: `updateTask` is called with a single
 * changed field by the kanban, the rows and the detail view, and the moment a
 * description could ride along on those, one of them could blank it.
 */
export interface CreateTaskData extends CreateOrUpdateTaskData {
  descriptionHtml?: string;
}

export const createTask = async (task: CreateTaskData): Promise<Task> => {
  const response = await baseClient.post<Task>('/tasks', task);
  return response.data;
};

// Partial: UpdateTaskDto is all-optional server-side, and the kanban/row/detail
// quick-edits should PATCH the one field they changed rather than echoing the
// whole task back.
export const updateTask = async (id: string, task: Partial<CreateOrUpdateTaskData>): Promise<Task> => {
  const response = await baseClient.patch<Task>(`/tasks/${id}`, task);
  return response.data;
};

export const addTagToTask = async (taskId: string, tagName: string): Promise<Tag> => {
  const response = await baseClient.post<Tag>(`/tasks/${taskId}/tags`, { name: tagName });
  return response.data;
};

export const removeTagFromTask = async (taskId: string, tagId: string): Promise<void> => {
  await baseClient.delete(`/tasks/${taskId}/tags/${tagId}`);
};

export const deleteTask = async (id: string): Promise<void> => {
  await baseClient.delete(`/tasks/${id}`);
};
