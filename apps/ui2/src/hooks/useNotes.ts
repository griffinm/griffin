import { useQuery, useMutation, useQueryClient, UseQueryResult, UseMutationResult } from '@tanstack/react-query';
import { fetchNotesByNotebook, fetchNoteById, createNote, updateNote, deleteNote, fetchRecentNotes, fetchPublicNote, shareNote, unshareNote, CreateOrUpdateNoteData } from '@/api/notesApi';
import { Note, PublicNote } from '@/types/note';
import { notifications } from '@mantine/notifications';

// Hook for fetching notes by notebook ID
export const useNotesByNotebook = (notebookId: string): UseQueryResult<Note[], Error> => {
  return useQuery({
    queryKey: ['notes', 'byNotebook', notebookId],
    queryFn: () => fetchNotesByNotebook(notebookId),
    enabled: !!notebookId, // Only run query if notebookId is provided
    staleTime: 2 * 60 * 1000, // 2 minutes
  });
};

// Hook for fetching a single note by ID. Pass { enabled: false } to defer the fetch
// (e.g. load full content only when a hover preview opens).
export const useNote = (
  id: string,
  options?: { enabled?: boolean },
): UseQueryResult<Note, Error> => {
  return useQuery({
    queryKey: ['note', id],
    queryFn: () => fetchNoteById(id),
    enabled: !!id && (options?.enabled ?? true), // Only run query if id is provided and not deferred
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
};

// Hook for creating a note
export const useCreateNote = (): UseMutationResult<Note, Error, { notebookId: string; note: CreateOrUpdateNoteData }, unknown> => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: ({ notebookId, note }: { notebookId: string; note: CreateOrUpdateNoteData }) => 
      createNote(notebookId, note),
    
    onSuccess: (data, variables) => {
      // Invalidate the notes list for this notebook
      queryClient.invalidateQueries({ queryKey: ['notes', 'byNotebook', variables.notebookId] });
      // Also invalidate all notes queries to be safe
      queryClient.invalidateQueries({ queryKey: ['notes'] });
    },
  });
};

// Hook for updating a note
export const useUpdateNote = (): UseMutationResult<Note, Error, { id: string; note: Partial<CreateOrUpdateNoteData> }, unknown> => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note: Partial<CreateOrUpdateNoteData> }) => 
      updateNote(id, note),
    
    onSuccess: (data) => {
      // Invalidate the specific note
      queryClient.invalidateQueries({ queryKey: ['note', data.id] });
      // Invalidate the notes list for this notebook
      queryClient.invalidateQueries({ queryKey: ['notes', 'byNotebook', data.notebookId] });
      // Also invalidate all notes queries
      queryClient.invalidateQueries({ queryKey: ['notes'] });
    },
  });
};

// Hook for deleting a note
export const useDeleteNote = (): UseMutationResult<void, Error, { id: string; notebookId: string }, unknown> => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: ({ id }: { id: string; notebookId: string }) => 
      deleteNote(id),
    
    onSuccess: (_, variables) => {
      // Invalidate the specific note
      queryClient.invalidateQueries({ queryKey: ['note', variables.id] });
      // Invalidate the notes list for this notebook
      queryClient.invalidateQueries({ queryKey: ['notes', 'byNotebook', variables.notebookId] });
      // Also invalidate all notes queries
      queryClient.invalidateQueries({ queryKey: ['notes'] });
      
      // Show success notification
      notifications.show({
        title: 'Success',
        message: 'Note deleted successfully',
        color: 'green',
      });
    },
    onError: () => {
      // Show error notification
      notifications.show({
        title: 'Error',
        message: 'Failed to delete note',
        color: 'red',
      });
    },
  });
};

// Hook for fetching recent notes
export const useRecentNotes = (limit = 5): UseQueryResult<Note[], Error> => {
  return useQuery({
    queryKey: ['notes', 'recent', limit],
    queryFn: () => fetchRecentNotes(limit),
    staleTime: 2 * 60 * 1000, // 2 minutes
  });
};

// Hook for fetching the public, read-only view of a shared note (no auth).
// `retry: false` so a revoked/invalid link fails fast to the "unavailable" state.
export const usePublicSharedNote = (token: string): UseQueryResult<PublicNote, Error> => {
  return useQuery({
    queryKey: ['publicNote', token],
    queryFn: () => fetchPublicNote(token),
    enabled: !!token,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
};

// Hook for enabling/regenerating a note's public share link
export const useShareNote = (): UseMutationResult<{ shareToken: string; shareUrl: string }, Error, string, unknown> => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => shareNote(id),
    onSuccess: (_data, id) => {
      // Refetch the note so its `shareToken` (share state) updates everywhere.
      queryClient.invalidateQueries({ queryKey: ['note', id] });
    },
    onError: () => {
      notifications.show({ title: 'Error', message: 'Failed to create share link', color: 'red' });
    },
  });
};

// Hook for revoking a note's public share link
export const useUnshareNote = (): UseMutationResult<void, Error, string, unknown> => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => unshareNote(id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ['note', id] });
    },
    onError: () => {
      notifications.show({ title: 'Error', message: 'Failed to stop sharing', color: 'red' });
    },
  });
};

