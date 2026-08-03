import { useCallback, useEffect, useRef } from 'react';
import type { Editor as TiptapEditor } from '@tiptap/core';
import { useUpdateNote } from './useNotes';

/** Matches the debounce the note editor has always used. */
export const SAVE_TIMEOUT = 500;

/**
 * Debounced autosave for an `<Editor>` bound to a note.
 *
 * Extracted when task descriptions became first-class notes: the same editor now
 * mounts in three hosts (the note page, the task page, the task modal) and each
 * one owning its own `setTimeout` is how the three would drift.
 *
 * `flushOnUnmount` is off by default so the note page keeps its current
 * behaviour — a pending save there is covered by the T1-7 save work, and
 * flushing on the delete-note path would PATCH a tombstone. Hosts that can
 * disappear mid-keystroke (the task modal closes on a click outside) turn it on,
 * or the last edit before closing is simply lost.
 */
export function useNoteAutosave(
  noteId: string | undefined,
  { flushOnUnmount = false }: { flushOnUnmount?: boolean } = {},
) {
  const updateNoteMutation = useUpdateNote();
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingRef = useRef<string | null>(null);

  // Effects below must not re-run when the mutation object identity changes on
  // every render, which is what would restart the debounce mid-typing.
  const mutateRef = useRef(updateNoteMutation.mutate);
  mutateRef.current = updateNoteMutation.mutate;

  const save = useCallback((content: string) => {
    if (!noteId) return;
    pendingRef.current = null;
    mutateRef.current({ id: noteId, note: { content } });
  }, [noteId]);

  /** Write any pending edit immediately. Safe to call when nothing is pending. */
  const flush = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (pendingRef.current !== null) {
      save(pendingRef.current);
    }
  }, [save]);

  const onUpdate = useCallback(({ editor }: { editor: TiptapEditor }) => {
    pendingRef.current = editor.getHTML();

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      if (pendingRef.current !== null) {
        save(pendingRef.current);
      }
    }, SAVE_TIMEOUT);
  }, [save]);

  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => {
    return () => {
      if (flushOnUnmount) {
        flushRef.current();
      } else if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [flushOnUnmount]);

  return { onUpdate, flush, isSaving: updateNoteMutation.isPending };
}
