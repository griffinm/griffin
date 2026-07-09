import { Modal, Stack, Text, Button, Group, TextInput, CopyButton } from '@mantine/core';
import { Note } from '@/types/note';
import { useShareNote, useUnshareNote } from '@/hooks/useNotes';
import { getUrl } from '@/constants/urls';

interface ShareNoteModalProps {
  opened: boolean;
  onClose: () => void;
  note: Note;
}

/**
 * Manage public sharing for a note: create/copy a public read-only link, or
 * stop sharing. Share state is read from the note's `shareToken`; the share/
 * unshare mutations invalidate the note query so this modal updates in place.
 */
export function ShareNoteModal({ opened, onClose, note }: ShareNoteModalProps) {
  const shareMutation = useShareNote();
  const unshareMutation = useUnshareNote();

  const isShared = !!note.shareToken;
  // Build the absolute link at render time (never call getUrl at module scope).
  const shareUrl = note.shareToken
    ? `${window.location.origin}${getUrl('sharedNote').path(note.shareToken)}`
    : '';

  return (
    <Modal opened={opened} onClose={onClose} title="Share note" centered>
      {!isShared ? (
        <Stack>
          <Text size="sm" c="dimmed">
            Create a public link to a read-only copy of this note. Anyone with the
            link can view it — no sign-in required.
          </Text>
          <Button
            loading={shareMutation.isPending}
            onClick={() => shareMutation.mutate(note.id)}
          >
            Create share link
          </Button>
        </Stack>
      ) : (
        <Stack>
          <Text size="sm" c="dimmed">
            Anyone with this link can view a read-only copy of this note.
          </Text>
          <Group gap="xs" wrap="nowrap">
            <TextInput
              readOnly
              value={shareUrl}
              style={{ flex: 1 }}
              onFocus={(e) => e.currentTarget.select()}
            />
            <CopyButton value={shareUrl}>
              {({ copied, copy }) => (
                <Button color={copied ? 'teal' : 'blue'} onClick={copy}>
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              )}
            </CopyButton>
          </Group>
          <Button
            variant="subtle"
            color="red"
            loading={unshareMutation.isPending}
            onClick={() => unshareMutation.mutate(note.id)}
          >
            Stop sharing
          </Button>
        </Stack>
      )}
    </Modal>
  );
}
