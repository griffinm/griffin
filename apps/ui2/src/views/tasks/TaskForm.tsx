import { Task, TaskPriority, TaskStatus } from "@/types/task";
import { Tag } from "@/types/tag";
import { useEffect, useRef, useState } from "react";
import { Button, Textarea } from "@mantine/core";
import { DatePickerInput } from "@mantine/dates";
import { PrioritySelect } from "./PrioritySelect";
import { StatusSelect } from "./StatusSelect";
import { IconCheck, IconX } from "@tabler/icons-react";
import '@mantine/dates/styles.css';
import { getDatePresets } from "./utils";
import { Editor, InsertMenu } from "@/components/Editor";
import { Editor as TiptapEditor } from '@tiptap/core';
import { StatusHistory } from "@/components/tasks/StatusHistory";
import { TagManager } from "@/components/TagManager";
import { useNote } from "@/hooks/useNotes";
import { useNoteAutosave } from "@/hooks/useNoteAutosave";

export interface TaskFormData {
  title: string;
  dueDate: Date;
  priority: TaskPriority;
  status: TaskStatus;
  tags?: Tag[];
  /**
   * Only ever set while creating. An existing task's description is a note that
   * autosaves itself, so it is never part of a submit.
   */
  descriptionHtml?: string;
}

export function TaskForm({
  task,
  onSubmit,
  onCancel,
  onDirtyChange,
}: {
  task?: Task,
  onSubmit?: (_data: TaskFormData) => void,
  onCancel?: () => void,
  /**
   * Reports whether there is description text that exists nowhere but this form.
   * The host uses it to guard closing. Must be referentially stable, or the
   * effect that reports it re-runs forever.
   */
  onDirtyChange?: (_dirty: boolean) => void,
}) {
  const [title, setTitle] = useState(task?.title || '');
  const [dueDate, setDueDate] = useState(task?.dueDate ? new Date(task.dueDate) : new Date());
  const [priority, setPriority] = useState(task?.priority || TaskPriority.MEDIUM);
  const [status, setStatus] = useState(task?.status || TaskStatus.TODO);
  const [tags, setTags] = useState<Tag[]>(task?.tags || []);
  // The Insert menu renders outside the field, so it needs the live editor.
  const [editor, setEditor] = useState<TiptapEditor | null>(null);

  // The description is a real note: it loads and saves on its own, through the
  // same path any other note uses, and is not part of this form's submit. An
  // unsaved new task has no note yet — until it does, the draft editor below
  // holds the text instead.
  const descriptionNoteId = task?.descriptionNoteId ?? undefined;
  const { data: descriptionNote } = useNote(descriptionNoteId ?? '', {
    enabled: !!descriptionNoteId,
  });
  // Closing the modal unmounts mid-debounce, so a pending edit is written out
  // rather than dropped.
  const { onUpdate } = useNoteAutosave(descriptionNoteId, { flushOnUnmount: true });

  // Before the task exists there is no note to bind to, so what you type lives
  // here and is posted with the task; the API writes it into the note it creates
  // alongside. Null rather than '' means "nothing worth sending" — TipTap
  // serialises an untouched document as `<p></p>`, and storing that would give a
  // brand-new task a description that only looks empty.
  //
  // Tracked as a flag rather than the HTML itself: this used to call
  // `getHTML()` into React state on every keystroke, which serialized the whole
  // document *and* re-rendered the modal, once per character. Nothing wanted
  // the HTML until submit, so it is read from the editor at submit instead
  // (§2.2 — the same defect the note body had).
  const [draftDirty, setDraftDirty] = useState(false);
  const draftEditorRef = useRef<TiptapEditor | null>(null);
  const descriptionDirty = !descriptionNoteId && draftDirty;

  useEffect(() => {
    onDirtyChange?.(descriptionDirty);
    // Disarm on unmount, or a form that goes away while dirty leaves its host
    // guarding a close against text that no longer exists.
    return () => onDirtyChange?.(false);
  }, [descriptionDirty, onDirtyChange]);

  // Saving swaps the draft editor for one bound to the new note, and that
  // remount drops the caret. Put it back, so writing carries on uninterrupted.
  const restoreFocusRef = useRef(false);
  const hadNoteRef = useRef(!!descriptionNoteId);
  useEffect(() => {
    if (descriptionNoteId && !hadNoteRef.current && draftDirty) {
      restoreFocusRef.current = true;
    }
    hadNoteRef.current = !!descriptionNoteId;
  }, [descriptionNoteId, draftDirty]);

  const handleDraftEditorReady = (instance: TiptapEditor | null) => {
    draftEditorRef.current = instance;
    setEditor(instance);
  };

  const handleBoundEditorReady = (instance: TiptapEditor | null) => {
    setEditor(instance);
    if (instance && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      instance.commands.focus('end');
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Serialized once, here. `undefined` rather than the editor's `<p></p>` for
    // an untouched document, or a brand-new task gets a description that only
    // looks empty.
    const draftEditor = draftEditorRef.current;
    const descriptionHtml =
      draftEditor && !draftEditor.isDestroyed && !draftEditor.isEmpty
        ? draftEditor.getHTML()
        : undefined;

    onSubmit?.({
      title,
      dueDate,
      priority,
      status,
      tags,
      descriptionHtml,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex h-full flex-col">
      {/* Scrollable content */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1">
        <div className="flex flex-col gap-6 sm:flex-row">
          {/* Left column — title + editor. flex-1 + min-w-0 give it a deterministic
              width so typing in the editor never reflows the layout. */}
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <Textarea
              value={title}
              variant="unstyled"
              placeholder="Task title"
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
              required
              rows={1}
              autosize
              maxRows={3}
              styles={{
                input: {
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.6rem',
                  fontWeight: 500,
                  lineHeight: 1.2,
                  padding: 0,
                },
              }}
            />
            <div className="w-full min-w-0">
              {!descriptionNoteId ? (
                <>
                  {/* No note to bind to yet, so this editor writes to state and
                      rides along on the create. `noteId` is deliberately absent
                      rather than empty: InsertMenu drops the entries whose nodes
                      need a note row, and the Question input rule switches
                      itself off, so nothing on offer here is inert. */}
                  <div className="mb-1 flex justify-end">
                    <InsertMenu editor={editor} />
                  </div>
                  <Editor
                    // Keyed apart from the bound editor below so saving is a
                    // clean remount, not React reconciling two TipTap instances
                    // configured against different notes.
                    key="draft"
                    value=""
                    placeholder="Describe this task…"
                    onUpdate={({ editor: instance }) =>
                      setDraftDirty(!instance.isEmpty)
                    }
                    onEditorReady={handleDraftEditorReady}
                    minHeight="180px"
                    maxHeight="340px"
                  />
                </>
              ) : !descriptionNote ? (
                // The editor must not mount before the body arrives — see the
                // comment on <Editor> below.
                <div
                  className="rounded border border-[var(--at-line)] px-3 py-6 text-sm text-[var(--mantine-color-dimmed)]"
                  style={{ minHeight: '180px' }}
                >
                  Loading description…
                </div>
              ) : (
                <>
                  <div className="mb-1 flex justify-end">
                    <InsertMenu editor={editor} noteId={descriptionNoteId} />
                  </div>
                  <Editor
                    // Content is initial-only in mui-tiptap, so the note id keys
                    // the mount the same way NoteView does. That only holds
                    // because the branch above waits for `descriptionNote`:
                    // the id rides along on the task and is therefore known a
                    // fetch earlier than the body, so keying on it alone mounted
                    // the editor with `''` and never re-read `value` when the
                    // content landed. The description rendered blank, and the
                    // first keystroke autosaved that blank over the real note.
                    key={descriptionNoteId}
                    value={descriptionNote.content ?? ''}
                    placeholder="Describe this task…"
                    onUpdate={onUpdate}
                    onEditorReady={handleBoundEditorReady}
                    noteId={descriptionNoteId}
                    minHeight="180px"
                    maxHeight="340px"
                  />
                </>
              )}
            </div>
          </div>

          {/* Right column — fixed width (replaces the invalid `sm:w-3/8`). */}
          <div className="flex flex-col gap-3.5 sm:w-72 sm:shrink-0 sm:border-l sm:border-[var(--at-line)] sm:pl-6">
            <div className="task-meta text-[10px] text-[var(--mantine-color-dimmed)]">Details</div>
            <DatePickerInput
              label="Due date"
              value={dueDate}
              onChange={(value) => setDueDate(value ? new Date(value) : new Date())}
              allowDeselect={false}
              presets={getDatePresets()}
              size="sm"
            />
            <PrioritySelect priority={priority} onChange={setPriority} size="sm" />
            <StatusSelect status={status} onChange={setStatus} size="sm" />

            <div>
              <label className="mb-1 block text-sm font-medium">Tags</label>
              <TagManager tags={tags} onChange={setTags} placeholder="Add tags..." />
            </div>
          </div>
        </div>

        {/* Status History */}
        {task?.statusHistory && task.statusHistory.length > 1 && (
          <div className="mt-6 border-t border-[var(--at-line)] pt-4">
            <StatusHistory history={task.statusHistory} />
          </div>
        )}
      </div>

      {/* Sticky footer */}
      <div className="flex shrink-0 justify-end gap-2 border-t border-[var(--at-line)] bg-[var(--mantine-color-body)] px-5 py-3">
        <Button type="button" size="sm" variant="default" onClick={onCancel} leftSection={<IconX size={16} />}>
          Cancel
        </Button>
        <Button type="submit" size="sm" leftSection={<IconCheck size={16} />}>
          Save
        </Button>
      </div>
    </form>
  );
}
