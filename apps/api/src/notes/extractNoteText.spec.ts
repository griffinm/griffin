import { extractNoteText } from './extractNoteText';

describe('extractNoteText', () => {
  it('returns empty string for absent content', () => {
    expect(extractNoteText(null)).toBe('');
    expect(extractNoteText(undefined)).toBe('');
    expect(extractNoteText('')).toBe('');
  });

  it('separates block elements and honours <br>', () => {
    expect(extractNoteText('<p>a</p><p>b</p>')).toBe('a\nb');
    expect(extractNoteText('<p>a<br>b</p>')).toBe('a\nb');
  });

  it('recovers prompt title and content, in document order', () => {
    const html =
      '<p>before</p>' +
      '<prompt title="Set up" status="done" content="Configure CUDA" collapsed="true"></prompt>' +
      '<p>after</p>';
    // Order is the point: a search snippet is a window around the match, so
    // appending recovered text at the end would show the wrong surroundings.
    expect(extractNoteText(html)).toBe('before\nSet up\nConfigure CUDA\nafter');
  });

  it('recovers question content and answer', () => {
    const html =
      '<question questionid="q1" questioncontent="How long is leave?" questionanswer="12 weeks"></question>';
    const out = extractNoteText(html);
    expect(out).toContain('How long is leave?');
    expect(out).toContain('12 weeks');
  });

  it('skips empty attribute segments rather than emitting blank lines', () => {
    const html =
      '<p>x</p><question questionid="q1" questioncontent="Q" questionanswer=""></question>';
    expect(extractNoteText(html)).toBe('x\nQ');
  });

  it('decodes entities', () => {
    expect(extractNoteText('<p>a &amp; b</p>')).toBe('a & b');
    expect(extractNoteText('<p>&quot;quoted&quot;</p>')).toBe('"quoted"');
    expect(extractNoteText('<p>1 &lt; 2 &gt; 0</p>')).toBe('1 < 2 > 0');
    expect(extractNoteText('<prompt title="R&amp;D" content="x"></prompt>')).toContain('R&D');
  });

  it('normalises the non-breaking spaces &nbsp; decodes to', () => {
    const out = extractNoteText('<p>a&nbsp;&nbsp;b</p>');
    expect(out).not.toMatch(/ /);
    expect(out).toBe('a b');
  });

  it('collapses the literal newlines stored inside prompt attributes', () => {
    // This is the real stored shape — 214 prompt bodies contain raw newlines.
    const html = '<prompt title="T" content="line one\n\nline two"></prompt>';
    expect(extractNoteText(html)).toBe('T\nline one line two');
  });

  it('contributes nothing for reference nodes', () => {
    // Encodes the deferral: their text lives in sibling tables, and resolving
    // it would make every caller async and DB-coupled.
    const html =
      '<p>keep</p>' +
      '<task taskid="t1"></task>' +
      '<datatable tableid="d1"></datatable>' +
      '<dropdown dropdownid="x" instanceid="y"></dropdown>';
    expect(extractNoteText(html)).toBe('keep');
  });

  it('does not let attribute text re-parse as markup', () => {
    const html = '<prompt title="T" content="<img src=x onerror=alert(1)>"></prompt>';
    const out = extractNoteText(html);
    // The angle brackets survive as text; nothing is interpreted as a tag.
    expect(out).toContain('<img src=x onerror=alert(1)>');
  });

  it('extracts ordinary prose from a realistic note', () => {
    const html =
      '<h2>Before the release</h2>' +
      '<ul data-type="taskList"><li data-checked="false"><div><p>Rebuild the index</p></div></li></ul>' +
      '<pre><code>npm run refresh-typesense</code></pre>';
    const out = extractNoteText(html);
    expect(out).toContain('Before the release');
    expect(out).toContain('Rebuild the index');
    expect(out).toContain('npm run refresh-typesense');
  });
});
