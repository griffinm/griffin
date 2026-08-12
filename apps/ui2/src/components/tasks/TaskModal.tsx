import { Modal, Button, ActionIcon, Group, Text } from "@mantine/core";
import { Task } from "@/types/task";
import { TaskForm, TaskFormData } from "@/views/tasks";
import { useMediaQuery } from "@mantine/hooks";
import { createTask, updateTask, addTagToTask, removeTagFromTask } from "@/api/tasksApi";
import { notifications } from "@mantine/notifications";
import { useQueryClient } from "@tanstack/react-query";
import { useTask } from "@/hooks/useTasks";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IconExternalLink, IconX } from "@tabler/icons-react";

export function TaskModal({
  task,
  open,
  onClose,
}: {
  task?: Task;
  open: boolean;
  onClose: () => void;
}) {
  const isMobile = useMediaQuery('(max-width: 768px)');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  
  // A task created in this modal stays open, now as an edit. The description is
  // a note that only exists once the task does, so closing on create would mean
  // you could never write one in the same pass.
  const [createdTaskId, setCreatedTaskId] = useState<string | null>(null);

  // Fetch full task data including statusHistory when editing an existing task
  const { data: fullTask } = useTask(task?.id || createdTaskId || '');

  // Use fullTask if available (editing), otherwise use the prop task (creating)
  const taskData = fullTask || task;

  // A description typed before the task exists lives only in TaskForm's state,
  // so closing would drop it. Everything else on this form is one field you can
  // retype; a paragraph is not, which is why only this arms the guard.
  const [descriptionDirty, setDescriptionDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Stable: TaskForm reports through an effect keyed on this identity.
  const handleDirtyChange = useCallback((dirty: boolean) => {
    setDescriptionDirty(dirty);
  }, []);

  // Every way out of this modal — footer Cancel, the header ✕, Escape and a
  // click on the overlay — funnels through here, so the guard cannot be walked
  // around by leaving through a different door.
  const requestClose = useCallback(() => {
    if (descriptionDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [descriptionDirty, onClose]);

  const discardAndClose = () => {
    setConfirmDiscard(false);
    setDescriptionDirty(false);
    onClose();
  };

  const handleOpenInPage = () => {
    if (taskData?.id) {
      onClose();
      navigate(`/tasks/${taskData.id}`);
    }
  };

  // Refetch task data when modal opens to ensure we have the latest data
  useEffect(() => {
    if (open && task?.id) {
      queryClient.invalidateQueries({ queryKey: ['task', task.id] });
    }
  }, [open, task?.id, queryClient]);

  /**
   * Forget the task created last time, so reopening for "New task" is blank.
   *
   * This hangs off the exit transition rather than firing on `!open`: the modal
   * keeps its children mounted while it fades, so clearing on close pulled
   * `taskData` — and with it the description's noteId — out from under a
   * TaskForm that was still on screen. Two things broke. The mounted <Editor>
   * was swapped back to the placeholder mid-fade, a *partial* unmount, which is
   * the only shape that trips the relocated-bubble crash documented in
   * Editor.tsx. And `useNoteAutosave`'s `flushOnUnmount` then ran with no
   * noteId: `save` early-returns while `flush` has already cleared the debounce
   * timer, so a description typed within 500ms of closing was dropped with no
   * PATCH at all — the exact loss `flushOnUnmount` exists to prevent.
   *
   * By the time this fires the children are gone and the flush has already run
   * against a live noteId.
   */
  const handleExited = () => setCreatedTaskId(null);

  const handleSubmit = async (formData: TaskFormData) => {
    try {
      let taskId: string;
      
      if (taskData?.id) {
        // Update existing task
        // No description: it is a note now, autosaved by the editor in TaskForm.
        await updateTask(taskData.id, {
          title: formData.title,
          dueDate: formData.dueDate,
          priority: formData.priority,
          status: formData.status,
        });
        taskId = taskData.id;
        
        // Sync tags for existing task
        const originalTags = taskData.tags || [];
        const newTags = formData.tags || [];
        
        // Find removed tags
        const removedTags = originalTags.filter(
          (tag) => !newTags.some((newTag) => newTag.id === tag.id)
        );
        
        // Find added tags
        const addedTags = newTags.filter(
          (tag) => !originalTags.some((origTag) => origTag.id === tag.id)
        );
        
        // Remove tags
        for (const tag of removedTags) {
          await removeTagFromTask(taskId, tag.id);
        }
        
        // Add tags
        for (const tag of addedTags) {
          await addTagToTask(taskId, tag.name);
        }
        
        notifications.show({
          title: 'Success',
          message: 'Task updated successfully',
          color: 'green',
        });
      } else {
        // Create new task
        // The API creates the description note alongside the task, so the form
        // can mount its editor as soon as this returns.
        const newTask = await createTask({
          title: formData.title,
          dueDate: formData.dueDate,
          priority: formData.priority,
          status: formData.status,
          // Whatever was written before the task existed. The API puts it in the
          // description note it creates alongside, so the editor that mounts a
          // moment from now already has it.
          descriptionHtml: formData.descriptionHtml,
        });
        taskId = newTask.id;

        // The text has a home now; closing can no longer lose it.
        setDescriptionDirty(false);
        
        // Add tags to new task
        if (formData.tags && formData.tags.length > 0) {
          for (const tag of formData.tags) {
            await addTagToTask(taskId, tag.name);
          }
        }
        
        // Stay open on the new task rather than closing: its description note
        // only exists now, so this is the first moment the editor can be shown.
        setCreatedTaskId(taskId);

        notifications.show({
          title: 'Task created',
          message: 'You can write its description now',
          color: 'green',
        });
      }

      // Invalidate all task queries to refetch data
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });

      // If we're editing a task, invalidate its specific query
      if (taskData?.id) {
        await queryClient.invalidateQueries({ queryKey: ['task', taskData.id] });
        onClose();
      }
    } catch (error) {
      console.error('Error saving task:', error);
      notifications.show({
        title: 'Error',
        message: taskData?.id ? 'Failed to update task' : 'Failed to create task',
        color: 'red',
      });
    }
  };

  const isEditing = !!taskData?.id;

  return (
    <Modal
      opened={open}
      onClose={requestClose}
      onExitTransitionEnd={handleExited}
      padding={0}
      withCloseButton={false}
      size={900}
      fullScreen={isMobile}
      overlayProps={{ backgroundOpacity: 0.4, blur: 2 }}
      styles={{
        content: {
          display: 'flex',
          flexDirection: 'column',
          ...(isMobile ? {} : { height: '86vh' }),
        },
        body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 0 },
      }}
    >
      {/* Header band */}
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--at-line)] px-5 py-3">
        <span className="task-meta text-[11px] text-[var(--mantine-color-dimmed)]">
          {isEditing ? 'Edit task' : 'New task'}
        </span>
        <div className="flex items-center gap-1">
          {isEditing && (
            <Button
              variant="subtle"
              size="xs"
              color="gray"
              leftSection={<IconExternalLink size={14} />}
              onClick={handleOpenInPage}
            >
              Open in page
            </Button>
          )}
          <ActionIcon variant="subtle" color="gray" onClick={requestClose} aria-label="Close">
            <IconX size={18} />
          </ActionIcon>
        </div>
      </div>

      {/* Form fills remaining height (its own scroll body + sticky footer) */}
      <div className="min-h-0 flex-1">
        <TaskForm
          task={taskData}
          onSubmit={handleSubmit}
          onCancel={requestClose}
          onDirtyChange={handleDirtyChange}
        />
      </div>

      {/*
        Nested inside the task modal rather than hoisted: it belongs to this
        modal's lifetime, and Mantine stacks the two correctly. `@mantine/modals`
        is not a dependency, so there is no openConfirmModal to reach for.
      */}
      <Modal
        opened={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title="Discard this description?"
        size="sm"
        centered
        zIndex={400}
      >
        <Text size="sm" c="dimmed">
          You&rsquo;ve written a description that hasn&rsquo;t been saved yet.
          Closing now discards it.
        </Text>
        <Group justify="flex-end" gap="sm" mt="lg">
          <Button variant="default" size="sm" onClick={() => setConfirmDiscard(false)}>
            Keep writing
          </Button>
          <Button color="red" size="sm" onClick={discardAndClose}>
            Discard
          </Button>
        </Group>
      </Modal>
    </Modal>
  );
}
