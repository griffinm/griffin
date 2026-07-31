import { parse } from 'node-html-parser';
import { buildNotePreview } from './buildNotePreview';

describe('buildNotePreview', () => {
  it('returns null for absent content', () => {
    expect(buildNotePreview(null)).toBeNull();
    expect(buildNotePreview('')).toBeNull();
  });

  it('keeps short content intact', () => {
    expect(buildNotePreview('<p>hello</p>')).toBe('<p>hello</p>');
  });

  it('returns null for content with nothing to show', () => {
    // Used to return '<p></p>', which renders as an empty padded box.
    expect(buildNotePreview('<p></p>')).toBeNull();
    expect(buildNotePreview('<title-bar></title-bar>')).toBeNull();
  });

  it('keeps markup that is itself the content', () => {
    expect(buildNotePreview('<img src="x.png">')).toContain('<img');
    expect(buildNotePreview('<hr>')).toContain('<hr');
  });

  it('drops unknown empty tags but keeps empty paragraphs', () => {
    const out = buildNotePreview('<p>a</p><title-bar></title-bar><p></p><p>b</p>');
    expect(out).not.toContain('title-bar');
    expect(out).toContain('<p>a</p>');
    expect(out).toContain('<p>b</p>');
  });

  describe('custom nodes', () => {
    it('surfaces a prompt title and body instead of bare markup', () => {
      const out = buildNotePreview(
        '<prompt title="Set up" status="done" content="Configure CUDA" collapsed="true"></prompt>',
      )!;
      expect(out).toContain('<strong>Set up</strong>');
      expect(out).toContain('Configure CUDA');
      // The raw node must not survive into the preview.
      expect(out).not.toContain('<prompt');
    });

    it('surfaces a question and its answer', () => {
      const out = buildNotePreview(
        '<question questionid="q1" questioncontent="How long is leave?" questionanswer="12 weeks"></question>',
      )!;
      expect(out).toContain('<strong>How long is leave?</strong>');
      expect(out).toContain('12 weeks');
      expect(out).not.toContain('questionid');
    });

    it('emits nothing for reference nodes', () => {
      const out = buildNotePreview(
        '<p>keep</p><task taskid="t1"></task><datatable tableid="d1"></datatable><dropdown dropdownid="x" instanceid="y"></dropdown>',
      );
      expect(out).toBe('<p>keep</p>');
    });

    it('never puts user text into an attribute', () => {
      const out = buildNotePreview(
        '<prompt title="T" content="<script>alert(1)</script>"></prompt>',
      )!;
      // Escaped into a text position — safe for dangerouslySetInnerHTML.
      expect(out).toContain('&lt;script&gt;');
      expect(out).not.toContain('<script>');
      // The only attribute present is our own literal class name.
      const el = parse(out).querySelector('p')!;
      expect(el.getAttribute('class')).toBe('preview-node preview-node--prompt');
      expect(Object.keys(el.attributes)).toEqual(['class']);
    });

    it('collapses the literal newlines stored in prompt bodies', () => {
      const out = buildNotePreview('<prompt title="T" content="one\n\ntwo"></prompt>')!;
      expect(out).toContain('one two');
      expect(out).not.toContain('\n\n');
    });
  });

  describe('budgets', () => {
    it('cuts inside a text node and stays well-formed', () => {
      const out = buildNotePreview(`<div><p>${'a'.repeat(500)}</p></div>`, {
        maxChars: 10,
      })!;
      expect(out).toContain('…');
      expect(out.endsWith('</p></div>')).toBe(true);
    });

    it('counts visible characters only, not markup', () => {
      const out = buildNotePreview('<p><strong>ab</strong>cd</p>', { maxChars: 4 })!;
      expect(parse(out).structuredText).toBe('abcd');
    });

    it('bounds the emitted HTML for markup-heavy content', () => {
      // A checklist: ~130 bytes of wrapper per item, zero visible characters.
      const item =
        '<li data-checked="false"><label><input type="checkbox"><span></span></label><div><p>x</p></div></li>';
      const html = `<ul data-type="taskList">${item.repeat(200)}</ul>`;

      const unbounded = buildNotePreview(html, { maxBytes: 1_000_000 })!;
      const bounded = buildNotePreview(html)!;

      expect(unbounded.length).toBeGreaterThan(5000);
      expect(bounded.length).toBeLessThan(3000);
      // Still parseable and closed despite the cut.
      expect(parse(bounded).querySelectorAll('ul')).toHaveLength(1);
    });

    it('remains well-formed at every truncation offset', () => {
      const html =
        '<div><ul><li><p>alpha</p></li><li><p>beta</p></li></ul><p>gamma</p></div>';
      for (let budget = 1; budget <= 20; budget++) {
        const out = buildNotePreview(html, { maxChars: budget });
        if (!out) continue;
        // A re-parse that round-trips proves nothing was left unclosed.
        expect(parse(out).toString()).toBe(out);
      }
    });
  });
});
