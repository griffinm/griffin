import { parse } from 'node-html-parser';
import { escapeAttr } from '../common/html';

/**
 * Repair for U-2: put a question's answer back into the note HTML.
 *
 * `Question/Component.tsx` renders purely from node attributes and never reads
 * its DB row, while `QuestionModal` writes only the row. So answering from the
 * Questions page leaves the note's `questionanswer=""` — and the next in-editor
 * Save PATCHes that empty string back over the real answer, unrecoverably.
 *
 * ── Why this splices bytes instead of using the DOM ────────────────────────
 *
 * `node-html-parser`'s `setAttribute` re-serializes the element's ENTIRE
 * `rawAttrs` string through a JSON.stringify-based quoter
 * (`dist/nodes/html.js:102-110`) that deletes backslashes and does not escape
 * `&`. Reproduced: setting only `questionanswer` on a tag whose
 * `questioncontent` contained `C:\tmp` silently turned it into `C:<TAB>mp` —
 * corruption of an attribute we never asked to touch. Against a schema with no
 * version history, on the first server-side note-content rewrite this codebase
 * has ever performed, that is not an acceptable risk.
 *
 * So: parse to READ (it decodes entities correctly, which is what makes values
 * comparable to DB rows) and splice the original string to WRITE. Nothing
 * outside the value span of `questionanswer="…"` is touched, which means
 * `questionid` stays the first attribute *by construction* — load-bearing,
 * because `associateQuestions.ts` matches `/<question\squestionid="([^"]+)"/`
 * and has no grace window, so a reorder would make every question invisible to
 * the pruner and the next ordinary save would soft-delete all of them.
 */

export interface AnswerPatch {
  questionId: string;
  /** The decoded, plain-text answer from the DB. Never pre-escaped. */
  answer: string;
}

export type SkipReason =
  /** No `<question>` tag with this id in the content. */
  | 'tag-not-found'
  /** The id appears more than once — refuse rather than guess. */
  | 'ambiguous'
  /** The tag has no `questionanswer` attribute; inserting one would change attribute count. */
  | 'no-answer-attribute'
  /** The HTML already carries an answer. Never overwrite a human's text. */
  | 'already-populated'
  /** TipTap would re-parse this value as a Number or boolean. See below. */
  | 'unsafe-value';

export interface RewriteResult {
  content: string;
  applied: { questionId: string; byteDelta: number }[];
  skipped: { questionId: string; reason: SkipReason }[];
}

/**
 * Matches a `<question …>` open tag, consuming quoted attribute values whole so
 * a raw `>` inside a value cannot terminate the tag early. (No such value
 * exists in the corpus today; this is the guard, not a fix.)
 */
const QUESTION_OPEN_TAG = /<question(?:\s+[\w:.-]+\s*=\s*"[^"]*")*\s*\/?>/g;
const ID_ATTR = /questionid\s*=\s*"([^"]*)"/;
const ANSWER_ATTR = /(questionanswer\s*=\s*")([^"]*)(")/;

/**
 * TipTap's `fromString` coerces attribute values: anything matching this, plus
 * `"true"`/`"false"`, re-parses as a Number or boolean. The node would then
 * PATCH a non-string `answer`, which `@IsString()` rejects — and
 * `useUpdateQuestion` has no `onError`, so the save fails silently. Refuse to
 * write such a value rather than plant that.
 */
const isCoercedByTipTap = (value: string): boolean =>
  /^[+-]?(?:\d*\.)?\d+$/.test(value) || value === 'true' || value === 'false';

export function rewriteQuestionAnswers(
  content: string,
  patches: AnswerPatch[],
): RewriteResult {
  const applied: RewriteResult['applied'] = [];
  const skipped: RewriteResult['skipped'] = [];

  // Read pass: decoded current values, so `&amp;` in the HTML compares equal to
  // `&` in the DB. Comparing raw bytes would flag already-correct rows.
  const decodedAnswers = new Map<string, string>();
  for (const el of parse(content).querySelectorAll('question')) {
    const id = el.getAttribute('questionid');
    if (id) decodedAnswers.set(id, el.getAttribute('questionanswer') ?? '');
  }

  // Locate pass: absolute offsets of each tag's questionanswer value.
  const tagsById = new Map<string, { valueStart: number; valueEnd: number }[]>();
  for (const match of content.matchAll(QUESTION_OPEN_TAG)) {
    const tagText = match[0];
    const id = tagText.match(ID_ATTR)?.[1];
    if (!id) continue;

    const answer = tagText.match(ANSWER_ATTR);
    const spans = tagsById.get(id) ?? [];
    if (answer?.index !== undefined) {
      const valueStart = match.index + answer.index + answer[1].length;
      spans.push({ valueStart, valueEnd: valueStart + answer[2].length });
    }
    tagsById.set(id, spans);
  }

  const edits: { valueStart: number; valueEnd: number; replacement: string }[] = [];

  for (const patch of patches) {
    const spans = tagsById.get(patch.questionId);

    if (!spans) {
      skipped.push({ questionId: patch.questionId, reason: 'tag-not-found' });
      continue;
    }
    if (spans.length === 0) {
      skipped.push({ questionId: patch.questionId, reason: 'no-answer-attribute' });
      continue;
    }
    if (spans.length > 1) {
      skipped.push({ questionId: patch.questionId, reason: 'ambiguous' });
      continue;
    }
    if ((decodedAnswers.get(patch.questionId) ?? '') !== '') {
      skipped.push({ questionId: patch.questionId, reason: 'already-populated' });
      continue;
    }
    if (isCoercedByTipTap(patch.answer)) {
      skipped.push({ questionId: patch.questionId, reason: 'unsafe-value' });
      continue;
    }

    const { valueStart, valueEnd } = spans[0];
    const replacement = escapeAttr(patch.answer);
    edits.push({ valueStart, valueEnd, replacement });
    applied.push({
      questionId: patch.questionId,
      byteDelta: replacement.length - (valueEnd - valueStart),
    });
  }

  // Apply right-to-left so earlier offsets stay valid.
  let next = content;
  for (const edit of edits.sort((a, b) => b.valueStart - a.valueStart)) {
    next = next.slice(0, edit.valueStart) + edit.replacement + next.slice(edit.valueEnd);
  }

  return { content: next, applied, skipped };
}

/**
 * Every `questionanswer` value masked out. If this differs between the original
 * and the rewritten content, the splice touched something it shouldn't have —
 * which proves the change rather than sampling it.
 */
export const maskAnswers = (content: string): string =>
  content.replace(/questionanswer\s*=\s*"[^"]*"/g, 'questionanswer="~"');

/** The question ids the pruner (`associateQuestions`) can see, in order. */
export const prunerVisibleIds = (content: string): string[] =>
  [...content.matchAll(/<question\squestionid="([^"]+)"/g)].map((m) => m[1]);
