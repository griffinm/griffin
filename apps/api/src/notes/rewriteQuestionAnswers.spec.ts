import { parse } from 'node-html-parser';
import {
  maskAnswers,
  prunerVisibleIds,
  rewriteQuestionAnswers,
} from './rewriteQuestionAnswers';

const tag = (id: string, content: string, answer: string) =>
  `<question questionid="${id}" questioncontent="${content}" questionanswer="${answer}"></question>`;

describe('rewriteQuestionAnswers', () => {
  it('writes the answer into an empty attribute', () => {
    const before = `<p>x</p>${tag('q1', 'How long is leave?', '')}`;
    const { content, applied, skipped } = rewriteQuestionAnswers(before, [
      { questionId: 'q1', answer: '12 weeks' },
    ]);

    expect(skipped).toEqual([]);
    expect(applied).toEqual([{ questionId: 'q1', byteDelta: 8 }]);
    expect(
      parse(content).querySelector('question')!.getAttribute('questionanswer'),
    ).toBe('12 weeks');
  });

  it('touches nothing outside the answer value', () => {
    const before = `<p>keep</p>${tag('q1', 'Q', '')}<p>also keep</p>`;
    const { content } = rewriteQuestionAnswers(before, [
      { questionId: 'q1', answer: 'A' },
    ]);
    // The proof, not a sample: mask every answer value and the rest must be identical.
    expect(maskAnswers(content)).toBe(maskAnswers(before));
  });

  it('keeps questionid first so associateQuestions can still see it', () => {
    const before = `${tag('q1', 'Q1', '')}${tag('q2', 'Q2', '')}`;
    const { content } = rewriteQuestionAnswers(before, [
      { questionId: 'q2', answer: 'second' },
      { questionId: 'q1', answer: 'first' },
    ]);
    expect(prunerVisibleIds(content)).toEqual(['q1', 'q2']);
    expect(prunerVisibleIds(content)).toEqual(prunerVisibleIds(before));
  });

  it('applies several patches in one pass without corrupting offsets', () => {
    const before = `${tag('q1', 'Q1', '')}<p>mid</p>${tag('q2', 'Q2', '')}`;
    const { content, applied } = rewriteQuestionAnswers(before, [
      { questionId: 'q1', answer: 'a-long-first-answer' },
      { questionId: 'q2', answer: 'b' },
    ]);
    expect(applied).toHaveLength(2);
    const els = parse(content).querySelectorAll('question');
    expect(els[0].getAttribute('questionanswer')).toBe('a-long-first-answer');
    expect(els[1].getAttribute('questionanswer')).toBe('b');
  });

  it('escapes so the value round-trips and cannot forge a tag', () => {
    const before = tag('q1', 'Q', '');
    const evil = 'see <question questionid="fake"> & "quoted"';
    const { content } = rewriteQuestionAnswers(before, [
      { questionId: 'q1', answer: evil },
    ]);

    expect(
      parse(content).querySelector('question')!.getAttribute('questionanswer'),
    ).toBe(evil);
    // The pruner must not be fooled into seeing a second question.
    expect(prunerVisibleIds(content)).toEqual(['q1']);
  });

  it('preserves backslashes — the case node-html-parser setAttribute destroys', () => {
    const before = tag('q1', 'Q', '');
    const answer = 'C:\\Users\\griffin';
    const { content } = rewriteQuestionAnswers(before, [
      { questionId: 'q1', answer },
    ]);
    expect(
      parse(content).querySelector('question')!.getAttribute('questionanswer'),
    ).toBe(answer);
  });

  it('leaves a sibling attribute containing a backslash alone', () => {
    const before = `<question questionid="q1" questioncontent="path C:\\tmp" questionanswer=""></question>`;
    const { content } = rewriteQuestionAnswers(before, [
      { questionId: 'q1', answer: 'ok' },
    ]);
    expect(
      parse(content).querySelector('question')!.getAttribute('questioncontent'),
    ).toBe('path C:\\tmp');
  });

  describe('refuses rather than guesses', () => {
    it('skips an id that is not present', () => {
      const { skipped, content } = rewriteQuestionAnswers('<p>x</p>', [
        { questionId: 'nope', answer: 'a' },
      ]);
      expect(skipped).toEqual([{ questionId: 'nope', reason: 'tag-not-found' }]);
      expect(content).toBe('<p>x</p>');
    });

    it('skips a duplicated id', () => {
      const before = `${tag('dup', 'Q', '')}${tag('dup', 'Q', '')}`;
      const { skipped, content } = rewriteQuestionAnswers(before, [
        { questionId: 'dup', answer: 'a' },
      ]);
      expect(skipped).toEqual([{ questionId: 'dup', reason: 'ambiguous' }]);
      expect(content).toBe(before);
    });

    it('skips a tag with no questionanswer attribute', () => {
      const before = '<question questionid="q1" questioncontent="Q"></question>';
      const { skipped, content } = rewriteQuestionAnswers(before, [
        { questionId: 'q1', answer: 'a' },
      ]);
      expect(skipped).toEqual([{ questionId: 'q1', reason: 'no-answer-attribute' }]);
      expect(content).toBe(before);
    });

    it('never overwrites an answer already in the HTML', () => {
      const before = tag('q1', 'Q', 'the human wrote this');
      const { skipped, content } = rewriteQuestionAnswers(before, [
        { questionId: 'q1', answer: 'from the db' },
      ]);
      expect(skipped).toEqual([{ questionId: 'q1', reason: 'already-populated' }]);
      expect(content).toBe(before);
    });

    it('treats an entity-encoded answer as populated', () => {
      // Raw bytes differ from the DB value; the decoded value is what counts.
      const before = tag('q1', 'Q', 'R&amp;D');
      const { skipped } = rewriteQuestionAnswers(before, [
        { questionId: 'q1', answer: 'R&D' },
      ]);
      expect(skipped).toEqual([{ questionId: 'q1', reason: 'already-populated' }]);
    });

    it.each(['42', '3.5', '-7', 'true', 'false'])(
      'skips %s, which TipTap would re-parse as a non-string',
      (answer) => {
        const { skipped } = rewriteQuestionAnswers(tag('q1', 'Q', ''), [
          { questionId: 'q1', answer },
        ]);
        expect(skipped).toEqual([{ questionId: 'q1', reason: 'unsafe-value' }]);
      },
    );
  });

  it('is idempotent — a second run finds nothing to do', () => {
    const before = tag('q1', 'Q', '');
    const first = rewriteQuestionAnswers(before, [
      { questionId: 'q1', answer: 'answer' },
    ]);
    const second = rewriteQuestionAnswers(first.content, [
      { questionId: 'q1', answer: 'answer' },
    ]);
    expect(second.applied).toEqual([]);
    expect(second.skipped).toEqual([
      { questionId: 'q1', reason: 'already-populated' },
    ]);
    expect(second.content).toBe(first.content);
  });
});
