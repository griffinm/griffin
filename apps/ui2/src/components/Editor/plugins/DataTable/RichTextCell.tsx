import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Link from '@tiptap/extension-link'
import { CellValue } from '@/types/dataTable'
import { useOpenNote } from '@/hooks/useOpenNote'
import { NoteLinkExtension } from '../NoteLink/Extension'
import { isEmptyValue } from './view'

/**
 * Extensions for the in-cell editor: markdown-style marks, paragraphs, and
 * bullet/ordered lists, plus "@" note links. Block nodes that don't belong in
 * a table cell (headings, blockquotes, code blocks, rules) are disabled —
 * which also trims the "@" menu to just "Link To Note": AtMenuList offers
 * only the actions whose nodes exist in the editor's schema, and skips
 * straight to the note search when that is the only one left.
 */
const cellExtensions = [
  StarterKit.configure({
    heading: false,
    blockquote: false,
    codeBlock: false,
    horizontalRule: false,
  }),
  Link.configure({ openOnClick: false }),
  NoteLinkExtension,
]

const asContent = (value: CellValue | undefined): string =>
  isEmptyValue(value) ? '' : String(value)

/**
 * The live editor, mounted only while its cell is being edited — a table can
 * hold hundreds of text cells, and one TipTap instance per cell would be far
 * too heavy. Changes stream upstream on every keystroke (the NodeView already
 * debounces persistence), so exiting edit mode just unmounts.
 */
function CellRichEditor({
  value,
  onChange,
  onExit,
}: {
  value: CellValue | undefined
  onChange: (_value: CellValue) => void
  onExit: () => void
}) {
  const lastSentRef = useRef<CellValue>(
    isEmptyValue(value) ? null : String(value),
  )

  const editor = useEditor({
    extensions: cellExtensions,
    content: asContent(value),
    autofocus: 'end',
    onUpdate: (ctx) => {
      // An empty doc round-trips as '<p></p>'; store null instead so
      // isEmptyValue and the empty-cell filters keep working.
      const next = ctx.editor.isEmpty ? null : ctx.editor.getHTML()
      lastSentRef.current = next
      onChange(next)
    },
  })

  // Focus explicitly once the instance exists: `autofocus` only applies to
  // the first instance, and StrictMode's dev double-mount recreates the
  // editor — leaving focus on the outer ProseMirror, where the next keystroke
  // would replace the selected table node.
  useEffect(() => {
    if (!editor) return undefined
    const frame = requestAnimationFrame(() => {
      if (!editor.isDestroyed) editor.commands.focus('end')
    })
    return () => cancelAnimationFrame(frame)
  }, [editor])

  // Apply real external changes (reload, column coercion) without clobbering
  // the caret on the echo of our own edits — same rationale as useDraft in
  // CellEditor.tsx.
  useEffect(() => {
    const normalized = isEmptyValue(value) ? null : (value as CellValue)
    if (!editor || normalized === lastSentRef.current) return
    lastSentRef.current = normalized
    editor.commands.setContent(asContent(normalized))
  }, [editor, value])

  return (
    <div
      className="data-table__rich-cell data-table__rich-cell--editing"
      // Keep keystrokes inside the cell (the Textarea this replaced needed
      // the same guard): without it the outer editor reacts to bubbled keys
      // and pulls focus out mid-typing.
      onKeyDown={(event) => {
        event.stopPropagation()
        // The "@" popup consumes Escape first (ProseMirror preventDefaults
        // keys it handles), so this only exits when no popup is open.
        if (event.key === 'Escape' && !event.isDefaultPrevented()) onExit()
      }}
      onBlur={(event) => {
        // Focus moving within the cell keeps edit mode. The "@" popup never
        // takes focus (its rows preventDefault on mousedown), so choosing a
        // note doesn't trigger this either.
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
          return
        }
        onExit()
      }}
    >
      <EditorContent editor={editor} />
    </div>
  )
}

/**
 * A text cell: a static read view of the stored rich-text HTML that swaps to
 * a nested TipTap editor on click. Text cells store TipTap HTML; legacy cells
 * hold plain strings, which render as text and upgrade to HTML on first edit.
 */
export function RichTextCell({
  value,
  onChange,
  placeholder,
}: {
  value: CellValue | undefined
  onChange: (_value: CellValue) => void
  placeholder?: string
}) {
  const [editing, setEditing] = useState(false)
  const { openNote } = useOpenNote()

  if (editing) {
    return (
      <CellRichEditor
        value={value}
        onChange={onChange}
        onExit={() => setEditing(false)}
      />
    )
  }

  const raw = asContent(value)
  return (
    <div
      className="data-table__rich-cell"
      role="button"
      tabIndex={0}
      onClick={(event) => {
        // Clicking a note-link pill navigates (the outer editor's handleClick
        // can't be relied on inside this NodeView); anywhere else edits.
        const pill = (event.target as HTMLElement).closest(
          '[data-type="noteLink"]',
        )
        const linkedNoteId = pill?.getAttribute('data-id')
        if (linkedNoteId) {
          openNote(linkedNoteId)
          return
        }
        setEditing(true)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          event.stopPropagation()
          setEditing(true)
        }
      }}
    >
      {raw === '' ? (
        <span className="data-table__rich-cell-placeholder">{placeholder}</span>
      ) : raw.startsWith('<') ? (
        // Stored TipTap HTML — same trust level as the note body itself,
        // which HtmlPreview also renders with dangerouslySetInnerHTML.
        <div dangerouslySetInnerHTML={{ __html: raw }} />
      ) : (
        <div>{raw}</div>
      )}
    </div>
  )
}
