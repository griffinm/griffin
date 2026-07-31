import { parse, NodeType, type HTMLElement, type Node, type TextNode } from 'node-html-parser';
import { escapeHtml } from '../common/html';
import { readCustomNodeText } from './customNodeText';

// HTML void elements have no children and no closing tag.
const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

/**
 * Real HTML we keep even when empty, because it carries meaning or spacing.
 * Anything else that renders nothing is dropped — most notably `<title-bar>`,
 * which appears in 326 notes, is declared by no extension in this repo, and
 * was being emitted verbatim into previews.
 */
const KNOWN_HTML_TAGS = new Set([
  'p', 'div', 'span', 'br', 'hr', 'img', 'input', 'label',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'pre', 'code', 'strong', 'em', 'b', 'i', 'u', 's', 'mark', 'a',
  'table', 'thead', 'tbody', 'tr', 'td', 'th', 'blockquote',
]);

/** Elements that are worth a preview even with no text of their own. */
const SELF_MEANINGFUL = /<(img|hr|table)\b/;

export interface NotePreviewOptions {
  /** Visible-character budget. */
  maxChars?: number;
  /**
   * Soft cap on emitted HTML. Markup costs nothing against `maxChars`, so a
   * checklist could previously produce 20KB of `<label><input>…` wrappers for
   * 300 visible characters — and `findAllForUser` is unpaginated, so that lands
   * in one response. Overshoot is bounded by one open tag plus the closing tags
   * still on the stack.
   */
  maxBytes?: number;
}

interface TruncateState {
  remaining: number;
  bytes: number;
}

const spend = (state: TruncateState, html: string): string => {
  state.bytes -= html.length;
  return html;
};

const serializeChildren = (parent: Node, state: TruncateState): string => {
  let out = '';
  for (const child of parent.childNodes) {
    if (state.remaining <= 0 || state.bytes <= 0) break;
    out += serializeNode(child, state);
  }
  return out;
};

/**
 * Render a custom node's attribute text as real preview content.
 *
 * The head segment (a prompt's title, a question's text) is bolded — which is
 * how this corpus already signals a heading — and the body follows. Every value
 * goes through `escapeHtml` into a TEXT position and never into an attribute:
 * that, rather than getting attribute escaping right, is what makes the result
 * safe for the `dangerouslySetInnerHTML` in `HtmlPreview`.
 */
const serializeCustomNode = (
  tag: string,
  inline: boolean,
  segments: string[],
  state: TruncateState,
): string => {
  const parts: string[] = [];

  for (const [index, segment] of segments.entries()) {
    if (state.remaining <= 0) break;
    const text =
      segment.length <= state.remaining
        ? segment
        : `${segment.slice(0, state.remaining)}…`;
    state.remaining -= Math.min(segment.length, state.remaining);
    parts.push(index === 0 ? `<strong>${escapeHtml(text)}</strong>` : escapeHtml(text));
  }

  if (parts.length === 0) return '';

  const wrapper = inline ? 'span' : 'p';
  return spend(
    state,
    `<${wrapper} class="preview-node preview-node--${tag}">${parts.join(' ')}</${wrapper}>`,
  );
};

const serializeNode = (node: Node, state: TruncateState): string => {
  if (state.remaining <= 0 || state.bytes <= 0) return '';

  if (node.nodeType === NodeType.TEXT_NODE) {
    const text = (node as TextNode).text; // entity-decoded visible text
    if (text.length <= state.remaining) {
      state.remaining -= text.length;
      return spend(state, node.toString()); // raw text, preserves original entities
    }
    // Budget runs out mid-text: cut at the boundary and finish with an ellipsis.
    const slice = text.slice(0, state.remaining);
    state.remaining = 0;
    return spend(state, escapeHtml(slice) + '…');
  }

  if (node.nodeType === NodeType.ELEMENT_NODE) {
    const el = node as HTMLElement;
    const tag = el.rawTagName;
    // Root/fragment node has no tag — just walk its children.
    if (!tag) return serializeChildren(el, state);

    // Custom nodes are atoms: their text lives in attributes (prompt, question)
    // or in another table (task, datatable, dropdown). Emitting the raw tag —
    // which is what used to happen — produced markup with no readable content.
    const custom = readCustomNodeText(el);
    if (custom) {
      return serializeCustomNode(custom.tag, custom.inline, custom.segments, state);
    }

    const openTag = `<${tag}${el.rawAttrs ? ` ${el.rawAttrs}` : ''}>`;
    if (VOID_TAGS.has(tag.toLowerCase())) return spend(state, openTag);

    // Emit the inner content first; the closing tag below is what keeps the
    // output well-formed even when the budget runs out deep inside this element.
    const inner = serializeChildren(el, state);
    if (!inner && !KNOWN_HTML_TAGS.has(tag.toLowerCase())) return '';

    return spend(state, `${openTag}${inner}</${tag}>`);
  }

  // Comments and anything else are dropped from the preview.
  return '';
};

/**
 * Build a short, well-formed HTML excerpt of a note's content for list/card previews.
 *
 * Keeps whole subtrees while a visible-character budget remains and only ever cuts
 * inside a text node, so the result can never contain a broken or unclosed tag.
 * Returns null when there is nothing worth showing.
 */
export function buildNotePreview(
  content: string | null,
  options: NotePreviewOptions = {},
): string | null {
  // null for empty content too, not '' — the column is nullable and "no
  // preview" should have one representation, not two.
  if (!content) return null;

  const { maxChars = 300, maxBytes = 2000 } = options;

  const root = parse(content);
  const html = serializeChildren(root, { remaining: maxChars, bytes: maxBytes }).trim();
  if (!html) return null;

  // A preview of `<p></p>` renders as an empty padded box on the card. Only
  // keep markup-only output when the markup is itself the content.
  const hasVisibleText = parse(html).structuredText.trim() !== '';
  if (!hasVisibleText && !SELF_MEANINGFUL.test(html)) return null;

  return html;
}
