import { Button, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import type { SaveStatus as Status } from '@/hooks/useNoteSave';

/**
 * Routine autosaves are silent so this slot does not appear, disappear, and
 * move the adjacent tag field while the user types. A failed save remains
 * visible because it needs an explicit retry action.
 */
export function SaveStatus({
  status,
  onRetry,
}: {
  status: Status;
  onRetry: () => void;
}) {
  if (status !== 'error') return null;

  return (
    <div
      role="status"
      aria-live="assertive"
      style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
    >
      <IconAlertTriangle size={15} color="var(--mantine-color-red-6)" />
      <Text size="xs" c="red" fw={500}>
        Not saved
      </Text>
      <Button size="compact-xs" variant="subtle" color="red" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
