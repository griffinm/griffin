import { ActionIcon, Text, Tooltip, useMantineTheme } from '@mantine/core';
import { IconX } from '@tabler/icons-react';
import { getShortNotebookPathString } from '@/utils/notebookPath';

/** Two text lines, still clearing the 52px header with room above and below. */
const TAB_HEIGHT = 38;

interface TabProps {
  noteId: string;
  title: string;
  /** Notebook ancestry, root -> leaf. Empty until the notebook is resolved. */
  pathSegments: string[];
  isActive: boolean;
  onClose: () => void;
  onClick: () => void;
}

/**
 * One open note. The notebook ancestry sits on a muted line above the title so
 * the title keeps the full width of the tab — notes that share a title (daily
 * notes, dated logs) are only told apart by the path.
 */
export function Tab({ title, pathSegments, isActive, onClose, onClick }: TabProps) {
  const theme = useMantineTheme();
  const shortPath = getShortNotebookPathString(pathSegments);
  const tooltipLabel = pathSegments.length > 0
    ? `${pathSegments.join(' / ')} / ${title}`
    : title;

  return (
    <Tooltip label={tooltipLabel} openDelay={500} withArrow position="bottom">
      <div
        onClick={onClick}
        style={{
          display: 'flex',
          alignItems: 'stretch',
          gap: 4,
          padding: '0 8px',
          borderRadius: theme.radius.sm,
          background: isActive ? 'var(--mantine-color-blue-light)' : 'var(--mantine-color-default-hover)',
          border: `1px solid ${isActive ? 'var(--mantine-color-blue-3)' : 'var(--mantine-color-default-border)'}`,
          cursor: 'pointer',
          maxWidth: 210,
          minWidth: 110,
          height: TAB_HEIGHT,
          flexShrink: 0,
          transition: 'background 0.15s ease',
        }}
        onMouseEnter={(e) => {
          if (!isActive) {
            e.currentTarget.style.background = 'var(--mantine-color-default)';
          }
        }}
        onMouseLeave={(e) => {
          if (!isActive) {
            e.currentTarget.style.background = 'var(--mantine-color-default-hover)';
          }
        }}
      >
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 1,
          }}
        >
          {shortPath && (
            <Text
              size="10px"
              c="dimmed"
              lh={1.2}
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {shortPath}
            </Text>
          )}
          <Text
            size="xs"
            fw={isActive ? 500 : 400}
            c={isActive ? 'blue.7' : undefined}
            lh={1.25}
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {title}
          </Text>
        </div>
        <ActionIcon
          size="xs"
          variant="subtle"
          color="gray"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          style={{ flexShrink: 0, alignSelf: 'center' }}
        >
          <IconX size={12} />
        </ActionIcon>
      </div>
    </Tooltip>
  );
}
