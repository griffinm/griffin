import { Outlet } from 'react-router-dom';
import '@/components/SharedNoteContent/shared-note.css';

/**
 * Layout for public, read-only shared notes. Unlike NoAuthLayout it has no
 * sidebar, no top nav, and — crucially — no auth redirect, so it renders for
 * anyone (logged out or in). Dark-only: all styling lives in shared-note.css
 * and is independent of the app's Mantine color scheme.
 */
export const PublicLayout = () => {
  return (
    <div className="shared-page">
      <Outlet />
    </div>
  );
};
