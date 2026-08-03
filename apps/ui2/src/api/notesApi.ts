import { baseClient } from "./baseClient";
import { Note, PublicNote } from "@/types/note";
import { Tag } from "@/types/tag";

export const fetchNotesByNotebook = async (notebookId: string): Promise<Note[]> => {
  const response = await baseClient.get<Note[]>(`/notebooks/${notebookId}/notes`);
  return response.data;
};

export const fetchNoteById = async (id: string): Promise<Note> => {
  const response = await baseClient.get<Note>(`/notes/${id}`);
  return response.data;
};

export interface CreateOrUpdateNoteData {
  title: string;
  content?: string;
  notebookId?: string;
  pinnedAt?: string | null;
}

export const createNote = async (notebookId: string, note: CreateOrUpdateNoteData): Promise<Note> => {
  const response = await baseClient.post<Note>(`/notebooks/${notebookId}/notes`, note);
  return response.data;
};

// Partial: the API's UpdateDto is a PartialType, and a content-only autosave
// should not have to resend the title it is not changing.
export const updateNote = async (id: string, note: Partial<CreateOrUpdateNoteData>): Promise<Note> => {
  const response = await baseClient.patch<Note>(`/notes/${id}`, note);
  return response.data;
};

export const deleteNote = async (id: string): Promise<void> => {
  await baseClient.delete(`/notes/${id}`);
};

export const fetchRecentNotes = async (limit = 5): Promise<Note[]> => {
  const response = await baseClient.get<Note[]>('/notes/recent', {
    params: { limit }
  });
  return response.data;
};

export const addTagToNote = async (noteId: string, tagName: string): Promise<Tag> => {
  const response = await baseClient.post<Tag>(`/notes/${noteId}/tags`, { name: tagName });
  return response.data;
};

export const removeTagFromNote = async (noteId: string, tagId: string): Promise<void> => {
  await baseClient.delete(`/notes/${noteId}/tags/${tagId}`);
};

// --- Public sharing ---------------------------------------------------------

/** Fetch the public, read-only view of a shared note (no auth required). */
export const fetchPublicNote = async (token: string): Promise<PublicNote> => {
  const response = await baseClient.get<PublicNote>(`/share/${token}`);
  return response.data;
};

/** Enable (or regenerate) public sharing for a note; returns the share token + absolute URL. */
export const shareNote = async (
  id: string,
): Promise<{ shareToken: string; shareUrl: string }> => {
  const response = await baseClient.post<{ shareToken: string; shareUrl: string }>(
    `/notes/${id}/share`,
  );
  return response.data;
};

/** Revoke public sharing for a note. */
export const unshareNote = async (id: string): Promise<void> => {
  await baseClient.delete(`/notes/${id}/share`);
};

