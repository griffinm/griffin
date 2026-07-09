import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { format } from 'date-fns';
import { usePublicSharedNote } from '@/hooks/useNotes';
import { SharedNoteContent } from '@/components/SharedNoteContent';
import { APP_NAME } from '@/constants/globals';

/**
 * Public, read-only page for a shared note. Renders the note's title and its
 * server-rendered static HTML inside a minimal dark document — no nav, no edit
 * affordances, no tags or owner identity. A revoked/invalid link resolves to a
 * neutral "unavailable" state (the API returns 404 for not-found, unshared, and
 * deleted alike, so we never reveal which).
 */
export default function SharedNotePage() {
  const { token } = useParams<{ token: string }>();
  const { data, isLoading, isError } = usePublicSharedNote(token ?? '');

  useEffect(() => {
    if (data?.title) {
      document.title = `${data.title} | ${APP_NAME}`;
    }
  }, [data?.title]);

  if (isLoading) {
    return (
      <main className="shared-note">
        <div className="shared-note__state">
          <div className="shared-note__spinner" />
        </div>
      </main>
    );
  }

  if (isError || !data) {
    return (
      <main className="shared-note">
        <div className="shared-note__state">
          <h2>This note isn&rsquo;t available</h2>
          <p>The link may be private or no longer shared.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="shared-note">
      <div className="shared-note__brand">
        <img src="/notes-icon.png" alt="" />
        <span>{APP_NAME}</span>
      </div>
      <h1 className="shared-note__title">{data.title || 'Untitled'}</h1>
      <p className="shared-note__meta">
        Last updated {format(new Date(data.updatedAt), 'MMM d, yyyy')}
      </p>
      <SharedNoteContent html={data.contentHtml} />
    </main>
  );
}
