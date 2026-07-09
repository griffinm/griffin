import './shared-note.css';

/**
 * Renders a shared note's server-rendered static HTML. The backend has already
 * resolved every interactive node (data tables, dropdowns, tasks, questions)
 * into static markup and stripped note-link ids, so this is a plain HTML
 * injection — no editor, no data fetching, no interactivity.
 */
export const SharedNoteContent = ({ html }: { html: string }) => {
  return (
    <div
      className="shared-note-content"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
