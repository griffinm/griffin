import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTabsContext } from '@/providers/TabsProvider';

export function useOpenNote() {
  const navigate = useNavigate();
  const { openTab } = useTabsContext();

  // Pass the notebook when the caller already has it — the tab renders the
  // note's notebook ancestry, and it saves the provider a lookup.
  const openNote = useCallback((noteId: string, knownTitle?: string, knownNotebookId?: string) => {
    openTab(noteId, knownTitle, knownNotebookId);
    navigate(`/notes/${noteId}`);
  }, [openTab, navigate]);

  return { openNote };
}
