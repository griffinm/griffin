/**
 * Title given to a note the moment it is created, by every one of the three
 * paths that create one (`CreateNotePage`, the dashboard `ActionBar`, and
 * `NotebookView`). A note still carrying it has never been named.
 */
export const NEW_NOTE_TITLE = 'New Note';

/**
 * Nodes that are content even though they contribute no text: they either
 * render something on their own (`img`, `hr`, `table`) or carry their text in
 * HTML attributes, where tag-stripping cannot see it (`prompt`, `question`,
 * `datatable`, `dropdown` — 12.2% of the corpus lives in those attributes, per
 * docs/note-editing.md §1).
 */
const CONTENT_BEARING_NODE =
  /<(img|hr|table|pre|blockquote|prompt|question|datatable|dropdown|task|iframe|video)\b/i;

/**
 * True when this HTML represents a note with nothing in it.
 *
 * Used to decide whether a never-named note is worth keeping, so it must not
 * report "empty" for a note whose only content is a pasted screenshot or a
 * prompt. The tag-stripping here is the naive regex that §2.10 rightly calls
 * unfit for the search index; it is safe only because the attribute-bearing
 * nodes are rejected by name before it runs, and because the question being
 * asked is "is there anything at all", not "what does it say".
 */
export function isEmptyNoteHtml(html?: string | null): boolean {
  if (!html) return true;
  if (CONTENT_BEARING_NODE.test(html)) return false;

  const text = html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, '')
    .trim();

  return text.length === 0;
}
