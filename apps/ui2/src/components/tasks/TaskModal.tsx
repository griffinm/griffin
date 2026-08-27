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
  
  // Fetch full task data including statusHistory when editing an existing task
  const { data: fullTask } = useTask(task?.id || '');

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
        
        notifications.show({
          title: 'Success',
          message: 'Task created successfully',
          color: 'green',
        });
      }

      // Invalidate all task queries to refetch data
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      await queryClient.invalidateQueries({ queryKey: ['task', taskId] });

      // Both paths close. Creating used to stay open, because the description
      // note only existed once the task did and this was the first moment its
      // editor could be shown — so every new task cost two Saves. The draft
      // editor removed that reason: the description is written before the task
      // exists and posted with it, so one Save is the whole job.
      onClose();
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
