/**
 * HTML escaping, in one place.
 *
 * These lived as private copies in `buildNotePreview.ts` and
 * `renderSharedNoteHtml.ts`. The server now also *writes* note HTML
 * (`rewriteQuestionAnswers.ts`) and emits user text into previews, so a third
 * copy was one drift away from a copy that escapes the wrong set.
 */

/** Escape text for an HTML *text* position. */
export const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Escape text for a double-quoted HTML *attribute* value.
 *
 * `<` and `>` are escaped too, which the HTML spec does not require inside a
 * quoted value. It is lossless (`getAttribute` and the browser both decode back
 * to the exact string) and it removes the one way a written attribute could
 * break `associateQuestions`: an answer containing the literal text
 * `<question questionid="…"` would otherwise create a phantom match in that
 * pruner's regex and get a real question soft-deleted on the next save.
 */
export const escapeAttr = (text: string): string =>
  escapeHtml(text).replace(/"/g, '&quot;');
