import { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor as TiptapEditor } from '@tiptap/core';
import { useUpdateNote } from './useNotes';

/** Quiet period after the last keystroke before a save goes out. */
export const SAVE_DEBOUNCE = 500;
/**
 * Hard ceiling on how long editing can defer a save. Without it the debounce is
 * unbounded: three minutes of typing with no 500ms pause sent zero requests, and
 * a reload in that window lost every character of it silently (§2.7).
 */
export const SAVE_MAX_WAIT = 3000;
/**
 * A save that finishes quickly should not flash "Saving…" at you. Below this,
 * the whole round trip happens without the status line ever changing.
 */
const SAVING_VISIBLE_AFTER = 400;
/** How long "Saved" lingers before the line goes quiet again. */
const SAVED_VISIBLE_FOR = 2000;

const DRAFT_PREFIX = 'griffin-note-draft:';
const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * `idle` renders nothing at all — including while there are unsaved changes,
 * because a permanent "unsaved" badge on an editor that saves every half second
 * is noise. `error` is the only state that persists.
 */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface StoredDraft {
  html: string;
  savedAt: number;
  baseVersion: number;
}

function readDraft(noteId: string): StoredDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + noteId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    if (typeof parsed?.html !== 'string' || typeof parsed?.baseVersion !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeDraft(noteId: string, draft: StoredDraft) {
  try {
    localStorage.setItem(DRAFT_PREFIX + noteId, JSON.stringify(draft));
  } catch {
    // Quota, private mode, or storage disabled. The buffer is a safety net, not
    // the save path — losing it must never break saving.
  }
}

function clearDraft(noteId: string) {
  try {
    localStorage.removeItem(DRAFT_PREFIX + noteId);
  } catch {
    /* see writeDraft */
  }
}

/** Drop buffers for notes that saved successfully long ago in another session. */
function sweepDrafts() {
  try {
    const cutoff = Date.now() - DRAFT_TTL_MS;
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(DRAFT_PREFIX)) continue;
      try {
        const parsed = JSON.parse(localStorage.getItem(key) ?? '') as StoredDraft;
        if (!parsed?.savedAt || parsed.savedAt < cutoff) localStorage.removeItem(key);
      } catch {
        localStorage.removeItem(key);
      }
    }
  } catch {
    /* see writeDraft */
  }
}

/**
 * The note body's save path.
 *
 * Everything that can write the note goes through one `runSave`, gated by a
 * dirty flag, so calling it from a debounce, a maxWait, a tab switch and an
 * unmount cannot produce four requests — or serialize the document four times.
 *
 * What it fixes, all from §2.7/§2.8:
 *   · the debounce had no ceiling, no unmount flush and no unload handling
 *   · a failed save changed nothing on screen (`retry: false` app-wide, and
 *     `useUpdateNote` had no `onError`), so an expired JWT silently dropped
 *     every keystroke that followed
 *   · title and content saves each resent the other from a possibly stale
 *     cache, so renaming a note within ~500ms of typing visibly reverted
 *
 * `shouldSave` is consulted immediately before every write. NoteView uses it to
 * keep the unmount flush from PATCHing a note it is about to delete for being
 * empty and unnamed.
 */
export function useNoteSave({
  noteId,
  getEditor,
  shouldSave,
}: {
  noteId: string | undefined;
  getEditor: () => TiptapEditor | null;
  shouldSave?: () => boolean;
}) {
  const updateNoteMutation = useUpdateNote();
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);

  const dirtyRef = useRef(false);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const maxWaitRef = useRef<NodeJS.Timeout | null>(null);
  const savingIndicatorRef = useRef<NodeJS.Timeout | null>(null);
  const savedIndicatorRef = useRef<NodeJS.Timeout | null>(null);
  const inFlightRef = useRef(false);
  /** The last HTML we tried to write, so Retry has something to send. */
  const pendingHtmlRef = useRef<string | null>(null);
  /**
   * The note version this editor's content corresponds to. Seeded on mount and
   * advanced by our own saves, so §2.16's reconcile can tell "the server moved
   * because of us" from "the server moved because something else wrote to it".
   */
  const baseVersionRef = useRef<number>(0);

  // The mutation object's identity changes every render; effects and callbacks
  // below must not re-subscribe because of that.
  const mutateRef = useRef(updateNoteMutation.mutateAsync);
  mutateRef.current = updateNoteMutation.mutateAsync;
  const shouldSaveRef = useRef(shouldSave);
  shouldSaveRef.current = shouldSave;
  const getEditorRef = useRef(getEditor);
  getEditorRef.current = getEditor;

  const clearTimers = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (maxWaitRef.current) {
      clearTimeout(maxWaitRef.current);
      maxWaitRef.current = null;
    }
  }, []);

  const sendSave = useCallback(
    (html: string) => {
      if (!noteId) return;

      inFlightRef.current = true;
      pendingHtmlRef.current = html;
      // Written *before* the request, not after: the point of the buffer is to
      // survive the request never completing.
      writeDraft(noteId, {
        html,
        savedAt: Date.now(),
        baseVersion: baseVersionRef.current,
      });

      if (savingIndicatorRef.current) clearTimeout(savingIndicatorRef.current);
      savingIndicatorRef.current = setTimeout(() => setStatus('saving'), SAVING_VISIBLE_AFTER);

      // mutateAsync, not mutate with per-call callbacks: React Query drops those
      // when the component unmounts mid-flight, which is exactly the shape of
      // the unmount flush — and is how every inserted question node used to be
      // destroyed (U-8).
      mutateRef.current({ id: noteId, note: { content: html } })
        .then((updated) => {
          inFlightRef.current = false;
          if (savingIndicatorRef.current) clearTimeout(savingIndicatorRef.current);
          baseVersionRef.current = updated.version;
          pendingHtmlRef.current = null;
          // Only a confirmed write clears the buffer.
          clearDraft(noteId);
          setLastSavedAt(new Date());
          setStatus('saved');
          if (savedIndicatorRef.current) clearTimeout(savedIndicatorRef.current);
          savedIndicatorRef.current = setTimeout(
            () => setStatus((s) => (s === 'saved' ? 'idle' : s)),
            SAVED_VISIBLE_FOR,
          );
        })
        .catch(() => {
          inFlightRef.current = false;
          if (savingIndicatorRef.current) clearTimeout(savingIndicatorRef.current);
          // Still unsaved, so the next edit — or Retry — tries again.
          dirtyRef.current = true;
          setStatus('error');
        });
    },
    [noteId],
  );

  /** Write now if there is anything to write. Safe to call at any time. */
  const flush = useCallback(() => {
    clearTimers();
    if (!dirtyRef.current) return;
    if (shouldSaveRef.current && !shouldSaveRef.current()) return;

    const editor = getEditorRef.current();
    if (!editor || editor.isDestroyed) return;

    dirtyRef.current = false;
    sendSave(editor.getHTML());
  }, [clearTimers, sendSave]);

  const flushRef = useRef(flush);
  flushRef.current = flush;

  /** Drop any pending save without writing it — the note is going away. */
  const cancel = useCallback(() => {
    clearTimers();
    dirtyRef.current = false;
  }, [clearTimers]);

  const onUpdate = useCallback(() => {
    dirtyRef.current = true;

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => flushRef.current(), SAVE_DEBOUNCE);

    // Armed once per burst, never restarted, so continuous typing still lands a
    // save every SAVE_MAX_WAIT.
    if (!maxWaitRef.current) {
      maxWaitRef.current = setTimeout(() => {
        maxWaitRef.current = null;
        flushRef.current();
      }, SAVE_MAX_WAIT);
    }
  }, []);

  const retry = useCallback(() => {
    const html = pendingHtmlRef.current;
    if (!noteId) return;
    if (html !== null) {
      dirtyRef.current = false;
      sendSave(html);
      return;
    }
    flushRef.current();
  }, [noteId, sendSave]);

  /** Called once when the editor is seeded, and whenever it is re-seeded. */
  const setBaseVersion = useCallback((version: number) => {
    baseVersionRef.current = version;
  }, []);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
  }, []);

  const isDirty = useCallback(() => dirtyRef.current, []);
  const isSaving = useCallback(() => inFlightRef.current, []);

  useEffect(() => {
    sweepDrafts();
  }, []);

  // Leaving the tab is the most common way to walk away mid-debounce. This is a
  // normal flush: the page is still alive and the request completes as usual.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushRef.current();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Closing or reloading the tab, where an axios request would be torn down
  // before it left. `keepalive` lets the browser finish it after the document
  // is gone; `credentials: 'include'` carries the JWT cookie, which is why this
  // is fetch and not sendBeacon — sendBeacon cannot set Content-Type.
  useEffect(() => {
    const onBeforeUnload = () => {
      if (!noteId || !dirtyRef.current) return;
      if (shouldSaveRef.current && !shouldSaveRef.current()) return;

      const editor = getEditorRef.current();
      if (!editor || editor.isDestroyed) return;

      const html = editor.getHTML();
      dirtyRef.current = false;
      writeDraft(noteId, {
        html,
        savedAt: Date.now(),
        baseVersion: baseVersionRef.current,
      });

      try {
        fetch(`/api/notes/${noteId}`, {
          method: 'PATCH',
          keepalive: true,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: html }),
        }).catch(() => {
          /* the buffer above is the fallback */
        });
      } catch {
        /* the buffer above is the fallback */
      }
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [noteId]);

  // Navigating to another note unmounts this one mid-debounce. Without this the
  // last half-second of typing was simply dropped.
  useEffect(() => {
    return () => {
      flushRef.current();
      if (savingIndicatorRef.current) clearTimeout(savingIndicatorRef.current);
      if (savedIndicatorRef.current) clearTimeout(savedIndicatorRef.current);
    };
  }, [noteId]);

  return {
    status,
    lastSavedAt,
    onUpdate,
    flush,
    cancel,
    retry,
    isDirty,
    isSaving,
    markDirty,
    setBaseVersion,
    readDraft,
    clearDraft,
  };
}
