import type { HTMLElement } from 'node-html-parser';

/**
 * The editor's custom nodes are ProseMirror *atoms*: they have no child text,
 * so every readable character they carry lives either in an HTML attribute or
 * in another table. Anything walking note HTML — search extraction, previews,
 * the LLM's note reader — has to know which is which, and until now none of
 * them did. `/<[^>]*>?/gm` deleted 12.4% of the corpus for exactly this reason.
 *
 * This module is the single answer to "what text does this node carry?".
 */

/**
 * Nodes whose readable text lives in attributes, in reading order.
 *
 * The attribute names are the *stored* lowercase forms. TipTap declares them
 * camelCase, but they round-trip through the browser's HTML serializer, which
 * lowercases attribute names.
 */
const ATTRIBUTE_TEXT: Record<string, readonly string[]> = {
  prompt: ['title', 'content'],
  question: ['questioncontent', 'questionanswer'],
};

/**
 * Nodes that are pure references — all of their text lives in a sibling table
 * (Task, DataTable, DropdownInstance), keyed by an id attribute.
 *
 * Deliberately NOT resolved here. Joining them would make every caller async
 * and DB-coupled — `buildNotePreview` runs inside the 500ms autosave path — and
 * would need cache invalidation on every cell edit. The payoff does not justify
 * it: 6 live data tables (26,881 chars, 1.3% of the corpus) and 16 dropdown
 * instances. Task text is already covered by the `tasks` search collection.
 */
const REFERENCE_ONLY = ['task', 'datatable', 'dropdown'] as const;

export const ATTRIBUTE_TEXT_TAGS: ReadonlySet<string> = new Set(
  Object.keys(ATTRIBUTE_TEXT),
);
export const REFERENCE_TAGS: ReadonlySet<string> = new Set(REFERENCE_ONLY);
export const CUSTOM_NODE_TAGS: ReadonlySet<string> = new Set([
  ...ATTRIBUTE_TEXT_TAGS,
  ...REFERENCE_TAGS,
]);

export interface CustomNodeText {
  /** Lowercased tag name, so callers can label or style by node type. */
  tag: string;
  /** True only for `dropdown`, which TipTap registers as `inline: true`. */
  inline: boolean;
  /**
   * Readable segments in reading order — entity-DECODED plain text with runs of
   * whitespace collapsed, empty segments dropped. Empty array for reference
   * nodes. This is NEVER HTML: every caller must escape before emitting.
   */
  segments: string[];
}

/** Collapse the literal newlines and runs stored in prompt bodies to single spaces. */
const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * Read the human-readable text a custom node carries.
 *
 * Takes an element rather than a string because callers already hold one —
 * re-parsing per node would be quadratic on a 75k-char note.
 *
 * Three outcomes, all of which callers need to distinguish:
 * - `null`            — not a custom node; handle it however you normally would.
 * - `segments: []`    — a custom node carrying no text; skip it entirely.
 * - `segments: [...]` — render these, escaped.
 */
export function readCustomNodeText(el: HTMLElement): CustomNodeText | null {
  const tag = el.rawTagName?.toLowerCase();
  if (!tag) return null;

  if (REFERENCE_TAGS.has(tag)) {
    return { tag, inline: tag === 'dropdown', segments: [] };
  }

  const attributes = ATTRIBUTE_TEXT[tag];
  if (!attributes) return null;

  const segments = attributes
    // getAttribute decodes entities (&quot; &amp; &gt;), which is what makes
    // the result comparable to a DB value and safe to re-escape.
    .map((name) => collapse(el.getAttribute(name) ?? ''))
    .filter((value) => value.length > 0);

  return { tag, inline: false, segments };
}
