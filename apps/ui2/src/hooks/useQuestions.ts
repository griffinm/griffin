import { useQuery, useMutation, useQueryClient, UseQueryResult, UseMutationResult } from '@tanstack/react-query';
import { notifications } from '@mantine/notifications';
import { fetchQuestions, fetchNoteQuestions, createQuestion, updateQuestion, CreateQuestionData, UpdateQuestionData } from '@/api/questionsApi';
import { Question } from '@/types/question';

// Every key starts with 'questions' so one invalidateQueries({ queryKey:
// ['questions'] }) still refreshes all of them.
const noteQuestionsKey = (noteId: string) => ['questions', 'note', noteId];

// Hook for fetching all questions
export const useQuestions = (includeAnswered = false): UseQueryResult<Question[], Error> => {
  return useQuery({
    queryKey: ['questions', includeAnswered],
    queryFn: () => fetchQuestions(includeAnswered),
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
};

/**
 * Questions belonging to one note, answered ones included — this is what the
 * `<question>` node views hydrate from. The key is shared, so a note with
 * twenty question nodes still makes one request.
 */
export const useNoteQuestions = (noteId?: string): UseQueryResult<Question[], Error> => {
  return useQuery({
    queryKey: noteQuestionsKey(noteId ?? ''),
    queryFn: () => fetchNoteQuestions(noteId as string),
    enabled: !!noteId,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
};

// Hook for creating a question
export const useCreateQuestion = (): UseMutationResult<Question, Error, { noteId: string; data: CreateQuestionData }, unknown> => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ noteId, data }: { noteId: string; data: CreateQuestionData }) =>
      createQuestion(noteId, data),

    onSuccess: () => {
      // Invalidate questions queries
      queryClient.invalidateQueries({ queryKey: ['questions'] });
    },

    onError: () => {
      notifications.show({
        title: 'Error',
        message: 'Failed to create question',
        color: 'red',
      });
    },
  });
};

// Hook for updating a question
export const useUpdateQuestion = (): UseMutationResult<Question, Error, { noteId: string; questionId: string; data: UpdateQuestionData }, unknown> => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ noteId, questionId, data }: { noteId: string; questionId: string; data: UpdateQuestionData }) =>
      updateQuestion(noteId, questionId, data),

    onSuccess: (question, { noteId }) => {
      // Seed the note's cache with the saved row before the refetch lands, so a
      // node view hydrating from it never briefly flashes the previous answer.
      queryClient.setQueryData<Question[]>(noteQuestionsKey(noteId), (previous) =>
        previous?.map((existing) =>
          existing.id === question.id ? { ...existing, ...question } : existing,
        ),
      );
      // Invalidate questions queries
      queryClient.invalidateQueries({ queryKey: ['questions'] });
    },

    onError: () => {
      // Without this the failure is invisible — a rejected PATCH left the node
      // showing an answer that was never stored.
      notifications.show({
        title: 'Error',
        message: 'Failed to save question',
        color: 'red',
      });
    },
  });
};
