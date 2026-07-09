import { useRef } from 'react'

export const MIN_COLUMN_WIDTH = 80
export const DEFAULT_COLUMN_WIDTH = 180
/** Pointer distance from the card's right edge that snaps to full width. */
const SNAP_ZONE_PX = 16

interface DragState {
  startX: number
  startWidth: number
  startTableWidth: number
  th: HTMLTableCellElement
  table: HTMLTableElement
  card: HTMLElement | null
  /**
   * Right edge of the full available width (the card's parent — the card
   * itself hugs the table in shrink mode, so its own edge tracks the drag).
   */
  boundaryRight: number | null
  /** Inline styles as React rendered them, restored on cancel / no-op drags. */
  thWidthCss: string
  tableWidthCss: string
  tableMinWidthCss: string
  cardWidthCss: string
}

/**
 * Drag handle on a header cell's right edge. Resizes only its own column:
 * writes th/table style.width imperatively during the drag (re-rendering the
 * table — and every nested rich-text cell editor — per pointermove is too
 * slow) and commits once on release through the normal column-update path.
 *
 * Dragging the LAST column into the snap zone at the card's right edge
 * commits fill mode instead (that column stretches, table goes full width);
 * the preview snaps live so the target state is visible before release.
 * Double-click resets the stored width.
 */
export function ResizeHandle({
  isLast,
  isFill,
  tableHasFill,
  onCommitWidth,
  onCommitFill,
  onReset,
}: {
  /** Rightmost data column — dragging it to the card edge fills the card. */
  isLast: boolean
  /** This column is the fill column (width-less, absorbs the slack). */
  isFill: boolean
  /** Some column fills — the table is full width and absorbs width changes. */
  tableHasFill: boolean
  onCommitWidth: (_width: number) => void
  onCommitFill: () => void
  onReset: () => void
}) {
  const dragRef = useRef<DragState | null>(null)

  const widthFor = (drag: DragState, clientX: number) =>
    Math.max(
      MIN_COLUMN_WIDTH,
      Math.round(drag.startWidth + clientX - drag.startX),
    )

  const inSnapZone = (drag: DragState, clientX: number) =>
    isLast &&
    drag.boundaryRight !== null &&
    clientX >= drag.boundaryRight - SNAP_ZONE_PX

  const restore = (drag: DragState) => {
    drag.th.style.width = drag.thWidthCss
    drag.table.style.width = drag.tableWidthCss
    drag.table.style.minWidth = drag.tableMinWidthCss
    if (drag.card) drag.card.style.width = drag.cardWidthCss
  }

  const endDrag = () => {
    dragRef.current?.th.classList.remove('is-resizing')
    dragRef.current = null
    document.body.style.cursor = ''
  }

  return (
    <div
      className="data-table__resize-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize column"
      draggable={false}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onReset()
      }}
      onPointerDown={(e) => {
        const th = e.currentTarget.closest('th')
        const table = th?.closest('table')
        if (!th || !table) return
        const card = th.closest<HTMLElement>('.data-table__card')
        // No text selection, no native/TipTap node drag, no sort click.
        e.preventDefault()
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        dragRef.current = {
          startX: e.clientX,
          startWidth: th.getBoundingClientRect().width,
          startTableWidth: table.getBoundingClientRect().width,
          th,
          table,
          card,
          boundaryRight:
            (card?.parentElement ?? card)?.getBoundingClientRect().right ??
            null,
          thWidthCss: th.style.width,
          tableWidthCss: table.style.width,
          tableMinWidthCss: table.style.minWidth,
          cardWidthCss: card?.style.width ?? '',
        }
        th.classList.add('is-resizing')
        // Pointer capture routes events, not the cursor — pin it for the drag.
        document.body.style.cursor = 'col-resize'
      }}
      onPointerMove={(e) => {
        const drag = dragRef.current
        if (!drag) return
        if (inSnapZone(drag, e.clientX)) {
          // Preview the full-width snap: the card spans the note again (its
          // fit-content width would be circular under a 100%-wide table) and
          // this column flexes to the card edge.
          if (drag.card) drag.card.style.width = 'auto'
          drag.th.style.width = ''
          drag.table.style.width = '100%'
          drag.table.style.minWidth = ''
          return
        }
        if (drag.card) drag.card.style.width = drag.cardWidthCss
        const width = widthFor(drag, e.clientX)
        drag.th.style.width = `${width}px`
        // Unless another column fills (and absorbs the delta), the table
        // itself grows/shrinks with the column.
        if (!tableHasFill || isFill) {
          const tableWidth = Math.round(
            drag.startTableWidth + (width - drag.startWidth),
          )
          drag.table.style.width = `${tableWidth}px`
          drag.table.style.minWidth = `${tableWidth}px`
        }
      }}
      onPointerUp={(e) => {
        const drag = dragRef.current
        if (!drag) return
        const width = widthFor(drag, e.clientX)
        const snapped = inSnapZone(drag, e.clientX)
        const moved = Math.abs(width - Math.round(drag.startWidth)) >= 2
        if (!snapped && !moved) {
          // A no-move release is a click (or half a double-click), not a
          // resize — put React's inline styles back.
          restore(drag)
          endDrag()
          return
        }
        endDrag()
        if (snapped) onCommitFill()
        else onCommitWidth(width)
      }}
      onPointerCancel={() => {
        const drag = dragRef.current
        if (!drag) return
        restore(drag)
        endDrag()
      }}
    />
  )
}
