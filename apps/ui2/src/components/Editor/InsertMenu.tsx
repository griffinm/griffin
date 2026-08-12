import { useState } from 'react'
import { Menu, Text, Tooltip, UnstyledButton } from '@mantine/core'
import type { Editor as TiptapEditor } from '@tiptap/core'
import {
  IconCheckbox,
  IconChevronDown,
  IconDatabase,
  IconHelp,
  IconPlus,
  IconSeparatorHorizontal,
  IconSettings,
  IconSourceCode,
  IconTable,
  IconTerminal2,
} from '@tabler/icons-react'
import { useCreateDropdownInstance, useDropdowns } from '@/hooks/useDropdowns'
import { DropdownConfigModal } from '@/components/dropdowns/DropdownConfigModal'
import { defaultColorOf, dotStyle } from '@/components/dropdowns/colors'

/**
 * The one control left from the 21-button menu bar (docs/note-editing.md §4 T2 ④).
 * It carries block insertion — the half of the old toolbar the selection bubble
 * can't serve — and lives in NoteView's title row so the editor field itself is
 * pure content.
 *
 * Temporary by design: the `/` command menu (T2-2) replaces it, at which point
 * this component and its call site are deleted. Rows therefore carry the typed
 * form of each command, so the menu teaches the grammar that outlives it.
 *
 * Not offered: the `<task>` node (zero created in all of 2026), alignment,
 * blockquote, underline, strikethrough and image-by-URL — see §5.
 */
export function InsertMenu({
  editor,
  noteId,
}: {
  editor: TiptapEditor | null
  noteId?: string
}) {
  const [configOpened, setConfigOpened] = useState(false)
  const { data: dropdowns } = useDropdowns()
  const createInstance = useCreateDropdownInstance()

  // Create the instance up front so the inserted node carries its instanceId
  // immediately (no reliance on an async attribute write after mount).
  const insertDropdown = async (dropdownId: string) => {
    if (!editor) return
    let instanceId = ''
    if (noteId) {
      try {
        const instance = await createInstance.mutateAsync({ dropdownId, noteId })
        instanceId = instance.id
      } catch {
        instanceId = ''
      }
    }
    editor
      .chain()
      .focus()
      .insertContent({ type: 'dropdown', attrs: { dropdownId, instanceId } })
      .run()
  }

  const hint = (text: string) => (
    <Text component="span" size="xs" c="dimmed" ff="monospace">
      {text}
    </Text>
  )

  return (
    <>
      <Menu shadow="md" width={248} position="bottom-end" withinPortal>
        <Menu.Target>
          <Tooltip label="Insert" openDelay={400} withArrow>
            <UnstyledButton
              className="insert-menu__target"
              aria-label="Insert"
              disabled={!editor}
              data-disabled={!editor || undefined}
            >
              <IconPlus size={15} />
              <span>Insert</span>
            </UnstyledButton>
          </Tooltip>
        </Menu.Target>

        <Menu.Dropdown>
          <Menu.Item
            leftSection={<IconTable size={16} />}
            onClick={() =>
              editor
                ?.chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
          >
            Table
          </Menu.Item>
          <Menu.Item
            leftSection={<IconCheckbox size={16} />}
            rightSection={hint('[] ')}
            onClick={() => editor?.chain().focus().toggleTaskList().run()}
          >
            Checklist
          </Menu.Item>
          <Menu.Item
            leftSection={<IconSourceCode size={16} />}
            rightSection={hint('```')}
            onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
          >
            Code block
          </Menu.Item>
          <Menu.Item
            leftSection={<IconSeparatorHorizontal size={16} />}
            rightSection={hint('---')}
            onClick={() => editor?.chain().focus().setHorizontalRule().run()}
          >
            Divider
          </Menu.Item>
          <Menu.Item
            leftSection={<IconTerminal2 size={16} />}
            rightSection={hint('/prompt ')}
            onClick={() => editor?.chain().focus().setPrompt().run()}
          >
            Prompt
          </Menu.Item>
          {/* A question node writes a row keyed to the note the moment it
              mounts, so without a note it renders and then quietly fails to
              save — offering it here is worse than not offering it. Kept in
              place rather than moved into the group below so the menu keeps
              its order everywhere a note does exist. */}
          {noteId && (
            <Menu.Item
              leftSection={<IconHelp size={16} />}
              onClick={() => editor?.chain().focus().setQuestion().run()}
            >
              Question
            </Menu.Item>
          )}

          {/* Both nodes create a backing row keyed to this note, so they can't be
              offered in the note-less task-description editor. Demoted to the
              bottom per §5 — 2 and 6 notes respectively. */}
          {noteId && (
            <>
              <Menu.Divider />
              <Menu.Label>This note only</Menu.Label>
              <Menu.Item
                leftSection={<IconDatabase size={16} />}
                onClick={() => editor?.chain().focus().setDataTable().run()}
              >
                Data table
              </Menu.Item>
              <Menu.Sub>
                <Menu.Sub.Target>
                  <Menu.Sub.Item leftSection={<IconChevronDown size={16} />}>
                    Dropdown
                  </Menu.Sub.Item>
                </Menu.Sub.Target>
                <Menu.Sub.Dropdown>
                  {dropdowns && dropdowns.length > 0 ? (
                    dropdowns.map((dropdown) => (
                      <Menu.Item
                        key={dropdown.id}
                        onClick={() => insertDropdown(dropdown.id)}
                        leftSection={<span style={dotStyle(defaultColorOf(dropdown))} />}
                      >
                        {dropdown.name}
                      </Menu.Item>
                    ))
                  ) : (
                    <Menu.Item disabled>
                      <Text size="sm" c="dimmed">
                        No dropdowns yet
                      </Text>
                    </Menu.Item>
                  )}
                  <Menu.Divider />
                  <Menu.Item
                    leftSection={<IconSettings size={14} />}
                    onClick={() => setConfigOpened(true)}
                  >
                    Configure…
                  </Menu.Item>
                </Menu.Sub.Dropdown>
              </Menu.Sub>
            </>
          )}
        </Menu.Dropdown>
      </Menu>

      <DropdownConfigModal
        opened={configOpened}
        onClose={() => setConfigOpened(false)}
      />
    </>
  )
}
