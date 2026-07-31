import { useCallback, useEffect, useRef, useState } from 'react'
import { BubbleMenu } from '@tiptap/react'
import type { Editor as TiptapEditor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { ActionIcon, Tooltip } from '@mantine/core'
import {
  IconBold,
  IconChevronDown,
  IconCode,
  IconHighlight,
  IconLink,
} from '@tabler/icons-react'

/**
 * The selection toolbar that replaced the fixed 21-control menu bar (see
 * docs/note-editing.md §4 T2 ④). Five controls: the three marks measured as
 * load-bearing (bold 736×, inline code 341×, links 308×), highlight, and a
 * "Turn into" control that also reports the caret's current block type —
 * the one job `MenuSelectHeading` did that nothing else replaces.
 *
 * Deliberately absent: italic (17 notes — keeps Mod+I, gets no button),
 * underline / strikethrough / blockquote (0 notes each), and alignment
 * (6 notes). See §5.
 */

/** `LinkMenuState.HIDDEN`. mui-tiptap exports the storage type but not the enum. */
const LINK_MENU_HIDDEN = 0

type LinkBubbleStorage = { state?: number }

/**
 * The "Turn into" offer surface. h4–h6 are omitted here but stay registered on
 * the schema — narrowing `Heading.levels` silently demotes stored `<h4>` to
 * `<p>` on the next save (§5).
 */
const BLOCKS: {
  id: string
  label: string
  /** The typed form, shown as a hint so the menu teaches the grammar it replaces. */
  hint?: string
  run: (_editor: TiptapEditor) => boolean
}[] = [
  { id: 'paragraph', label: 'Text', hint: '⌘⌥0', run: (e) => e.chain().focus().setParagraph().run() },
  { id: 'h1', label: 'Heading 1', hint: '⌘⌥1', run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run() },
  { id: 'h2', label: 'Heading 2', hint: '⌘⌥2', run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  { id: 'h3', label: 'Heading 3', hint: '⌘⌥3', run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run() },
  { id: 'taskList', label: 'Checklist', hint: '[] ', run: (e) => e.chain().focus().toggleTaskList().run() },
  { id: 'bulletList', label: 'Bullet list', hint: '- ', run: (e) => e.chain().focus().toggleBulletList().run() },
  { id: 'orderedList', label: 'Numbered list', hint: '1. ', run: (e) => e.chain().focus().toggleOrderedList().run() },
  { id: 'codeBlock', label: 'Code block', hint: '```', run: (e) => e.chain().focus().toggleCodeBlock().run() },
]

/**
 * What the caret is sitting in. Reports h4–h6 honestly even though they aren't
 * offered above, so the control never claims a block is plain text when it isn't.
 */
function activeBlockLabel(editor: TiptapEditor): string {
  if (editor.isActive('heading')) {
    const level = editor.getAttributes('heading').level as number | undefined
    return level ? `Heading ${level}` : 'Heading'
  }
  if (editor.isActive('taskList')) return 'Checklist'
  if (editor.isActive('bulletList')) return 'Bullet list'
  if (editor.isActive('orderedList')) return 'Numbered list'
  if (editor.isActive('codeBlock')) return 'Code block'
  return 'Text'
}

function isBlockActive(editor: TiptapEditor, id: string): boolean {
  if (id === 'paragraph') return activeBlockLabel(editor) === 'Text'
  if (id.startsWith('h')) return editor.isActive('heading', { level: Number(id.slice(1)) })
  return editor.isActive(id)
}

export function BubbleToolbar({ editor }: { editor: TiptapEditor | null }) {
  const [turnOpen, setTurnOpen] = useState(false)
  const linkButtonRef = useRef<HTMLButtonElement>(null)

  // `BubbleMenu` registers its plugin once and captures `shouldShow` then — the
  // React wrapper's effect only depends on [editor, element]. So this has to be
  // a stable closure that reads live state at call time, never a prop.
  const shouldShow = useCallback(
    ({ editor: e, state, from, to }: { editor: TiptapEditor; state: TiptapEditor['state']; from: number; to: number }) => {
      if (!e.isEditable) return false
      // Atom nodes (Prompt, DataTable, Dropdown, Question, images) select as a
      // whole node; no mark applies to them.
      if (state.selection instanceof NodeSelection) return false
      if (state.selection.empty || from === to) return false
      // Triple-clicking an empty block yields a non-empty range with no text.
      if (!state.doc.textBetween(from, to, ' ').trim()) return false
      // Marks are meaningless inside a code block, and mui-tiptap's TableBubbleMenu
      // already owns the caret whenever it is inside a table (83 tables, 67 notes).
      if (e.isActive('codeBlock') || e.isActive('table')) return false
      // The link bubble occupies the same anchor — let it win rather than stack.
      const linkMenu = e.storage.linkBubbleMenuHandler as LinkBubbleStorage | undefined
      if (linkMenu && linkMenu.state !== LINK_MENU_HIDDEN) return false
      return true
    },
    [],
  )

  // Close the block picker whenever the selection moves — including the move
  // caused by choosing an entry, which is what dismisses it after a click.
  useEffect(() => {
    if (!editor) return undefined
    const close = () => setTurnOpen(false)
    editor.on('selectionUpdate', close)
    editor.on('blur', close)
    return () => {
      editor.off('selectionUpdate', close)
      editor.off('blur', close)
    }
  }, [editor])

  if (!editor) return null

  const blockLabel = activeBlockLabel(editor)

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="formatBubble"
      shouldShow={shouldShow}
      tippyOptions={{
        placement: 'top',
        maxWidth: 'none',
        duration: 120,
        // MUST stay inside the React root. tippy physically relocates this
        // element, and React 18 delegates events at the root container — park
        // it under <body> (tippy's default) and every onClick here silently
        // stops firing while the bubble still renders and still receives native
        // events. `#root` has no overflow or transform, so nothing clips.
        // (The "@" popup gets away with document.body only because
        // ReactRenderer gives it a render root of its own.)
        appendTo: () => document.getElementById('root') ?? document.body,
      }}
    >
      <div
        className="bubble-toolbar"
        // Keep the editor focused so the selection the bubble acts on survives
        // the click. Click still fires; only the focus change is suppressed.
        onMouseDown={(event) => event.preventDefault()}
      >
        <Tooltip label="Bold" openDelay={400} withArrow>
          <ActionIcon
            variant={editor.isActive('bold') ? 'light' : 'subtle'}
            color={editor.isActive('bold') ? undefined : 'gray'}
            size="md"
            aria-label="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <IconBold size={16} />
          </ActionIcon>
        </Tooltip>

        <Tooltip label="Inline code" openDelay={400} withArrow>
          <ActionIcon
            variant={editor.isActive('code') ? 'light' : 'subtle'}
            color={editor.isActive('code') ? undefined : 'gray'}
            size="md"
            aria-label="Inline code"
            onClick={() => editor.chain().focus().toggleCode().run()}
          >
            <IconCode size={16} />
          </ActionIcon>
        </Tooltip>

        <Tooltip label="Link" openDelay={400} withArrow>
          <ActionIcon
            ref={linkButtonRef}
            variant={editor.isActive('link') ? 'light' : 'subtle'}
            color={editor.isActive('link') ? undefined : 'gray'}
            size="md"
            aria-label="Link"
            onClick={() =>
              editor.commands.openLinkBubbleMenu({
                anchorEl: linkButtonRef.current,
                placement: 'bottom',
              })
            }
          >
            <IconLink size={16} />
          </ActionIcon>
        </Tooltip>

        <Tooltip label="Highlight" openDelay={400} withArrow>
          <ActionIcon
            variant={editor.isActive('highlight') ? 'light' : 'subtle'}
            color={editor.isActive('highlight') ? undefined : 'gray'}
            size="md"
            aria-label="Highlight"
            onClick={() => editor.chain().focus().toggleHighlight().run()}
          >
            <IconHighlight size={16} />
          </ActionIcon>
        </Tooltip>

        <span className="bubble-toolbar__divider" />

        <button
          type="button"
          className="bubble-toolbar__turn"
          aria-expanded={turnOpen}
          aria-haspopup="menu"
          onClick={() => setTurnOpen((open) => !open)}
        >
          {blockLabel}
          <IconChevronDown size={13} />
        </button>

        {turnOpen && (
          // Rendered inside the bubble element on purpose: BubbleMenuPlugin's
          // blur handler only forgives focus moving to a descendant, so a
          // portaled dropdown would dismiss the bubble as it opened.
          <div className="at-menu-panel bubble-toolbar__panel" role="menu">
            <div className="bubble-toolbar__panel-label">Turn into</div>
            {BLOCKS.map((block) => (
              <button
                type="button"
                key={block.id}
                role="menuitem"
                className="bubble-toolbar__panel-row"
                data-active={isBlockActive(editor, block.id) || undefined}
                onClick={() => {
                  block.run(editor)
                  setTurnOpen(false)
                }}
              >
                <span className="bubble-toolbar__panel-row-label">{block.label}</span>
                {block.hint && <kbd>{block.hint}</kbd>}
              </button>
            ))}
          </div>
        )}
      </div>
    </BubbleMenu>
  )
}
