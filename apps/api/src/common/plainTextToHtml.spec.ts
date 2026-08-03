import { plainTextToHtml } from './html';
import { descriptionToNoteContent } from '../scripts/backfill-task-description-notes';

describe('plainTextToHtml', () => {
  it('returns null for nothing to convert', () => {
    expect(plainTextToHtml(null)).toBeNull();
    expect(plainTextToHtml(undefined)).toBeNull();
    expect(plainTextToHtml('')).toBeNull();
    expect(plainTextToHtml('   \n  \n ')).toBeNull();
  });

  it('wraps a single line in one paragraph', () => {
    expect(plainTextToHtml('Follow up with Ben')).toBe('<p>Follow up with Ben</p>');
  });

  it('splits blank lines into paragraphs', () => {
    expect(plainTextToHtml('First para\n\nSecond para')).toBe(
      '<p>First para</p><p>Second para</p>',
    );
  });

  it('keeps single newlines as hard breaks, which is how a Textarea showed them', () => {
    expect(plainTextToHtml('-Cam\n-Ben\n-Austin')).toBe('<p>-Cam<br>-Ben<br>-Austin</p>');
  });

  it('normalises CRLF', () => {
    expect(plainTextToHtml('a\r\nb')).toBe('<p>a<br>b</p>');
  });

  it('tolerates blank lines that carry whitespace', () => {
    expect(plainTextToHtml('a\n   \nb')).toBe('<p>a</p><p>b</p>');
  });

  it('escapes text so a description containing markup cannot inject nodes', () => {
    expect(plainTextToHtml('a < b & c > d')).toBe('<p>a &lt; b &amp; c &gt; d</p>');
  });

  it('escapes a literal task node rather than reproducing it', () => {
    // associateTasks matches /<task\s+taskid="([^"]*)">/ with no fallback, so an
    // unescaped one here would be a phantom match against a real row.
    expect(plainTextToHtml('<task taskid="abc">')).toBe(
      '<p>&lt;task taskid="abc"&gt;</p>',
    );
  });
});

describe('descriptionToNoteContent', () => {
  it('passes editor-written HTML through untouched', () => {
    const html = '<ul data-type="taskList"><li data-checked="true"><div><p>Done</p></div></li></ul>';
    expect(descriptionToNoteContent(html)).toBe(html);
  });

  it('treats a bare paragraph as HTML', () => {
    expect(descriptionToNoteContent('<p>Already rich</p>')).toBe('<p>Already rich</p>');
  });

  it('converts plain text', () => {
    expect(descriptionToNoteContent('Document:\nhttps://example.com')).toBe(
      '<p>Document:<br>https://example.com</p>',
    );
  });

  it('does not mistake a comparison for markup', () => {
    expect(descriptionToNoteContent('if a < b then')).toBe('<p>if a &lt; b then</p>');
  });

  it('returns null for an empty description', () => {
    expect(descriptionToNoteContent(null)).toBeNull();
    expect(descriptionToNoteContent('')).toBeNull();
  });
});
