import { Menu, ActionIcon, Text, Badge } from '@mantine/core';
import { IconChevronDown, IconX } from '@tabler/icons-react';
import { Tab as TabType } from '@/types/tabs';
import { getShortNotebookPathString } from '@/utils/notebookPath';

interface OverflowTab extends TabType {
  /** Notebook ancestry, root -> leaf. Resolved by TabBar. */
  pathSegments: string[];
}

interface OverflowMenuProps {
  tabs: OverflowTab[];
  activeTabId: string | null;
  onTabClick: (_noteId: string) => void;
  onTabClose: (_noteId: string) => void;
}

export function OverflowMenu({ tabs, activeTabId, onTabClick, onTabClose }: OverflowMenuProps) {
  if (tabs.length === 0) return null;

  return (
    <Menu shadow="md" width={240} position="bottom-end">
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" size="sm">
          <Badge size="xs" circle color="gray">
            {tabs.length}
          </Badge>
          <IconChevronDown size={14} style={{ marginLeft: 2 }} />
        </ActionIcon>
      </Menu.Target>

      <Menu.Dropdown>
        <Menu.Label>More tabs</Menu.Label>
        {tabs.map((tab) => {
          const shortPath = getShortNotebookPathString(tab.pathSegments);

          return (
            <Menu.Item
              key={tab.noteId}
              onClick={() => onTabClick(tab.noteId)}
              rightSection={
                <ActionIcon
                  size="xs"
                  variant="subtle"
                  color="gray"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTabClose(tab.noteId);
                  }}
                >
                  <IconX size={12} />
                </ActionIcon>
              }
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                {shortPath && (
                  <Text
                    size="10px"
                    c="dimmed"
                    lh={1.2}
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: 170,
                    }}
                  >
                    {shortPath}
                  </Text>
                )}
                <Text
                  size="sm"
                  fw={activeTabId === tab.noteId ? 500 : 400}
                  c={activeTabId === tab.noteId ? 'blue.7' : undefined}
                  lh={1.3}
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    maxWidth: 170,
                  }}
                >
                  {tab.title}
                </Text>
              </div>
            </Menu.Item>
          );
        })}
      </Menu.Dropdown>
    </Menu>
  );
}
