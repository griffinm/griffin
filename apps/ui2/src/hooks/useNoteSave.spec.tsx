// @vitest-environment jsdom

import type { Editor as TiptapEditor } from '@tiptap/core';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_DEBOUNCE, useNoteSave, type SaveStatus } from './useNoteSave';

const { mutateAsync } = vi.hoisted(() => ({ mutateAsync: vi.fn() }));

vi.mock('./useNotes', () => ({
  useUpdateNote: () => ({ mutateAsync, isPending: false }),
}));

function deferred<T>() {
  let resolve!: (_value: T) => void;
  let reject!: (_reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('useNoteSave', () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    mutateAsync.mockReset();
    localStorage.clear();
    container = document.createElement('div');
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('acknowledges local versions and queues a newer edit behind an active save', async () => {
    const firstSave = deferred<{ version: number }>();
    const secondSave = deferred<{ version: number }>();
    mutateAsync
      .mockImplementationOnce(() => firstSave.promise)
      .mockImplementationOnce(() => secondSave.promise);

    let html = '<p>first edit</p>';
    const editor = {
      isDestroyed: false,
      getHTML: () => html,
    } as unknown as TiptapEditor;
    const onSavedVersion = vi.fn();

    let result!: {
      status: SaveStatus;
      onUpdate: () => void;
      setBaseVersion: (_version: number) => void;
      isSaving: () => boolean;
    };
    function Harness() {
      result = useNoteSave({
        noteId: 'note-1',
        getEditor: () => editor,
        onSavedVersion,
      });
      return null;
    }

    await act(async () => {
      root.render(<Harness />);
    });

    act(() => {
      result.setBaseVersion(1);
      result.onUpdate();
      vi.advanceTimersByTime(SAVE_DEBOUNCE);
    });

    expect(mutateAsync).toHaveBeenCalledTimes(1);
    expect(mutateAsync).toHaveBeenLastCalledWith({
      id: 'note-1',
      note: { content: '<p>first edit</p>' },
    });
    expect(result.status).toBe('idle');

    html = '<p>second edit</p>';
    act(() => {
      result.onUpdate();
      vi.advanceTimersByTime(SAVE_DEBOUNCE);
    });

    // The second edit is due, but must not overlap the first request.
    expect(mutateAsync).toHaveBeenCalledTimes(1);

    await act(async () => {
      firstSave.resolve({ version: 2 });
      await firstSave.promise;
    });

    // The local version is accepted before the queued save starts. NoteView
    // uses this callback to avoid treating version 2 as an outside edit.
    expect(onSavedVersion).toHaveBeenLastCalledWith('note-1', 2);
    expect(mutateAsync).toHaveBeenCalledTimes(2);
    expect(onSavedVersion.mock.invocationCallOrder[0]).toBeLessThan(
      mutateAsync.mock.invocationCallOrder[1],
    );
    expect(mutateAsync).toHaveBeenLastCalledWith({
      id: 'note-1',
      note: { content: '<p>second edit</p>' },
    });
    expect(result.isSaving()).toBe(true);

    await act(async () => {
      secondSave.resolve({ version: 3 });
      await secondSave.promise;
    });

    expect(onSavedVersion).toHaveBeenLastCalledWith('note-1', 3);
    expect(result.isSaving()).toBe(false);
    expect(result.status).toBe('idle');
  });
});
