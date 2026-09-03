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

interface PendingSave {
  noteId: string;
  html: string;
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
  onSavedVersion,
}: {
  noteId: string | undefined;
  getEditor: () => TiptapEditor | null;
  shouldSave?: () => boolean;
  /** Acknowledge this editor's own version before reconciliation can inspect it. */
  onSavedVersion?: (_noteId: string, _version: number) => void;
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
  /** One coalesced pending document per note, kept in insertion order. */
  const queuedSavesRef = useRef<Map<string, PendingSave>>(new Map());
  const drainQueueRef = useRef<() => boolean>(() => false);
  /** The last HTML we tried to write, so Retry has something to send. */
  const pendingSaveRef = useRef<PendingSave | null>(null);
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
  const onSavedVersionRef = useRef(onSavedVersion);
  onSavedVersionRef.current = onSavedVersion;
  const currentNoteIdRef = useRef(noteId);
  currentNoteIdRef.current = noteId;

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
    (pending: PendingSave) => {
      const { noteId: targetNoteId, html, baseVersion } = pending;
      inFlightRef.current = true;
      pendingSaveRef.current = pending;
      // Written *before* the request, not after: the point of the buffer is to
      // survive the request never completing.
      writeDraft(targetNoteId, {
        html,
        savedAt: Date.now(),
        baseVersion,
      });

      if (savingIndicatorRef.current) clearTimeout(savingIndicatorRef.current);
      savingIndicatorRef.current = setTimeout(() => {
        if (currentNoteIdRef.current === targetNoteId) setStatus('saving');
      }, SAVING_VISIBLE_AFTER);

      // mutateAsync, not mutate with per-call callbacks: React Query drops those
      // when the component unmounts mid-flight, which is exactly the shape of
      // the unmount flush — and is how every inserted question node used to be
      // destroyed (U-8).
      mutateRef.current({ id: targetNoteId, note: { content: html } })
        .then((updated) => {
          // React Query writes the PATCH response into the note cache before
          // mutateAsync resolves. Advance NoteView's conflict baseline before
          // dropping the in-flight guard, or our own version bump can be
          // mistaken for an outside edit on the next render.
          onSavedVersionRef.current?.(targetNoteId, updated.version);
          inFlightRef.current = false;
          if (savingIndicatorRef.current) clearTimeout(savingIndicatorRef.current);
          if (currentNoteIdRef.current === targetNoteId) {
            baseVersionRef.current = updated.version;
          }
          pendingSaveRef.current = null;
          // Only a confirmed write clears the buffer.
          clearDraft(targetNoteId);

          // A queued edit for this same note was based on the version that just
          // succeeded. Carry the acknowledgement forward before sending it.
          const queuedForThisNote = queuedSavesRef.current.get(targetNoteId);
          if (queuedForThisNote) {
            queuedSavesRef.current.set(targetNoteId, {
              ...queuedForThisNote,
              baseVersion: updated.version,
            });
          }

          // A debounce/unmount may have made a newer document due while this
          // request was running. Start that write now, keeping requests ordered
          // and ensuring an older response can never clear a newer in-flight
          // save's state.
          if (drainQueueRef.current()) return;

          // The view can move to another note while an unmount flush finishes.
          // Do not display note A's acknowledgement in note B's title row.
          if (currentNoteIdRef.current !== targetNoteId) return;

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
          // If the user already navigated away, do not show this note's failure
          // on the newly opened note. Its local draft remains available.
          if (currentNoteIdRef.current !== targetNoteId) {
            drainQueueRef.current();
            return;
          }
          // Still unsaved, so the next edit — or Retry — tries again.
          dirtyRef.current = true;
          setStatus('error');
        });
    },
    [],
  );

  /** Write now if there is anything to write. Safe to call at any time. */
  const flush = useCallback(() => {
    clearTimers();
    if (!noteId) return;
    if (!dirtyRef.current) return;
    if (shouldSaveRef.current && !shouldSaveRef.current()) return;

    const editor = getEditorRef.current();
    if (!editor || editor.isDestroyed) return;

    const html = editor.getHTML();
    const pending = {
      noteId,
      html,
      baseVersion: baseVersionRef.current,
    };
    dirtyRef.current = false;

    if (inFlightRef.current) {
      // Coalesce all edits made during the active request into one latest-value
      // write. Buffer it now as this may be an unmount flush and the editor may
      // no longer exist by the time the first request completes.
      queuedSavesRef.current.set(noteId, pending);
      writeDraft(noteId, {
        html,
        savedAt: Date.now(),
        baseVersion: pending.baseVersion,
      });
      return;
    }

    // The live editor supersedes anything previously queued after a failure.
    queuedSavesRef.current.delete(noteId);
    sendSave(pending);
  }, [clearTimers, noteId, sendSave]);

  const flushRef = useRef(flush);
  flushRef.current = flush;

  /** Drop any pending save without writing it — the note is going away. */
  const cancel = useCallback(() => {
    clearTimers();
    dirtyRef.current = false;
    if (noteId) queuedSavesRef.current.delete(noteId);
  }, [clearTimers, noteId]);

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
    if (!noteId) return;
    if (inFlightRef.current) return;

    // If the editor changed after the failed attempt, its live document is the
    // newest value and must win over both the attempted and queued snapshots.
    if (dirtyRef.current) {
      flushRef.current();
      return;
    }

    const queued = queuedSavesRef.current.get(noteId);
    const pending = queued ?? pendingSaveRef.current;
    if (!pending || pending.noteId !== noteId) return;
    queuedSavesRef.current.delete(noteId);
    sendSave(pending);
  }, [noteId, sendSave]);

  const drainQueue = useCallback(() => {
    if (inFlightRef.current) return false;

    const nextEntry = queuedSavesRef.current.entries().next();
    if (nextEntry.done) return false;

    const [queuedNoteId, queued] = nextEntry.value;
    let next = queued;
    if (dirtyRef.current && currentNoteIdRef.current === queuedNoteId) {
      const editor = getEditorRef.current();
      if (editor && !editor.isDestroyed) {
        // Edits made after the queued snapshot supersede it. They are already
        // based on the save that just succeeded, so send the newest document.
        clearTimers();
        next = { ...queued, html: editor.getHTML() };
        dirtyRef.current = false;
      }
    }

    if (
      currentNoteIdRef.current === queuedNoteId &&
      shouldSaveRef.current &&
      !shouldSaveRef.current()
    ) {
      queuedSavesRef.current.delete(queuedNoteId);
      return false;
    }

    queuedSavesRef.current.delete(queuedNoteId);
    sendSave(next);
    return true;
  }, [clearTimers, sendSave]);
  drainQueueRef.current = drainQueue;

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
