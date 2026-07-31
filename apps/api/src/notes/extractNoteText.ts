import { parse } from 'node-html-parser';
import { escapeHtml } from '../common/html';
import { CUSTOM_NODE_TAGS, readCustomNodeText } from './customNodeText';

/**
 * Note HTML → plain text, for anything that needs to *read* a note: the search
 * index, and the LLM's note reader.
 *
 * Replaces three divergent implementations:
 *   - `search.service.ts` addNote's `/<[^>]*>?/gm` regex chain
 *   - the copy-paste of it in `scripts/refresh-typesense.ts`
 *   - `addObject`'s note branch, which did no stripping at all and indexed raw
 *     TipTap HTML — so the two "rebuild" paths produced different indexes
 *
 * The regex deleted the entire opening tag of `<prompt title="…" content="…">`,
 * taking the attribute text with it: 244,674 chars of prompt bodies plus the
 * question content/answer pairs, ~12.4% of the corpus, invisible to search.
 */
export function extractNoteText(html: string | null | undefined): string {
  if (!html) return '';

  const root = parse(html);

  // Splice attribute-borne text into the document as real paragraphs, in place.
  // Position matters: a search snippet is a window around the match, so text
  // appended at the end would be shown with the wrong surroundings.
  //
  // Custom nodes are atoms and never nest, so replacing them while walking a
  // snapshot of the matches is safe.
  for (const tag of CUSTOM_NODE_TAGS) {
    for (const el of root.querySelectorAll(tag)) {
      const custom = readCustomNodeText(el);
      if (!custom) continue;
      // Reference nodes yield no segments and are dropped entirely.
      el.replaceWith(
        custom.segments.map((s) => `<p>${escapeHtml(s)}</p>`).join(''),
      );
    }
  }

  return (
    root.structuredText
      // U+00A0 is what `&nbsp;` decodes to. The old chain stripped the entity
      // by name; a real parser hands us the character instead.
      .replace(/\u00a0/g, ' ')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}
