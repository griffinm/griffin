import { Button, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import type { SaveStatus as Status } from '@/hooks/useNoteSave';

/**
 * The save state, in the title row.
 *
 * Deliberately silent most of the time. An editor that writes every half second
 * does not need a permanent badge announcing it, and a "Saving…" that flashes on
 * every keystroke is worse than nothing — so `saving` only ever reaches this
 * component after the request has been in flight long enough to be worth
 * mentioning, and `saved` fades out on its own.
 *
 * The failure state is the one that stays, because until this existed a failed
 * save looked exactly like a successful one (§2.7): the delete path had both a
 * success and an error toast, and the operation that runs thousands of times a
 * week had neither.
 */
export function SaveStatus({
  status,
  onRetry,
}: {
  status: Status;
  onRetry: () => void;
}) {
  if (status === 'idle') return null;

  if (status === 'error') {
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

  return (
    <Text
      role="status"
      aria-live="polite"
      size="xs"
      c="dimmed"
      style={{
        flexShrink: 0,
        opacity: status === 'saved' ? 0.75 : 0.55,
        transition: 'opacity 200ms ease',
      }}
    >
      {status === 'saving' ? 'Saving…' : 'Saved'}
    </Text>
  );
}
