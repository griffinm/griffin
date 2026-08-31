import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Tab, TabsState } from '@/types/tabs';
import { fetchNoteById } from '@/api/notesApi';

const STORAGE_KEY = 'griffin-note-tabs';

interface TabsContextProps {
  tabs: Tab[];
  activeTabId: string | null;
  openTab: (_noteId: string, _title?: string, _notebookId?: string) => void;
  closeTab: (_noteId: string) => void;
  setActiveTab: (_noteId: string) => void;
  updateTabTitle: (_noteId: string, _title: string) => void;
  updateTabNotebook: (_noteId: string, _notebookId: string) => void;
}

const loadTabsFromStorage = (): TabsState => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (e) {
    console.error('Failed to load tabs from localStorage:', e);
  }
  return { tabs: [], activeTabId: null };
};

const saveTabsToStorage = (state: TabsState) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error('Failed to save tabs to localStorage:', e);
  }
};

export const TabsContext = createContext<TabsContextProps>({
  tabs: [],
  activeTabId: null,
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  openTab: () => {},
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  closeTab: () => {},
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  setActiveTab: () => {},
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  updateTabTitle: () => {},
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  updateTabNotebook: () => {},
});

export function useTabsContext() {
  const context = useContext(TabsContext);
  if (!context) {
    throw new Error('useTabsContext must be used within a TabsProvider');
  }
  return context;
}

export function TabsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  // Note ids we've already tried to resolve a notebook for, so the backfill
  // below runs at most once per tab per session.
  const backfilledNotebooksRef = useRef<Set<string>>(new Set());

  const [tabs, setTabs] = useState<Tab[]>(() => loadTabsFromStorage().tabs);
  const [activeTabId, setActiveTabId] = useState<string | null>(() => loadTabsFromStorage().activeTabId);

  // Persist to localStorage on state change
  useEffect(() => {
    saveTabsToStorage({ tabs, activeTabId });
  }, [tabs, activeTabId]);

  // Sync active tab with current route
  useEffect(() => {
    const match = location.pathname.match(/^\/notes\/([^/]+)$/);
    if (match) {
      const noteId = match[1];
      if (tabs.some(t => t.noteId === noteId)) {
        setActiveTabId(noteId);
      }
    }
  }, [location.pathname, tabs]);

  const openTab = useCallback((noteId: string, title?: string, notebookId?: string) => {
    setTabs(currentTabs => {
      const existingTab = currentTabs.find(t => t.noteId === noteId);
      if (existingTab) {
        // Tab already exists, just activate it — but fill in the notebook if the
        // caller knows it and the stored tab predates that field.
        if (notebookId && !existingTab.notebookId) {
          return currentTabs.map(t => (t.noteId === noteId ? { ...t, notebookId } : t));
        }
        return currentTabs;
      }
      // Create new tab
      const newTab: Tab = {
        noteId,
        title: title || 'Untitled',
        addedAt: Date.now(),
        notebookId,
      };
      return [...currentTabs, newTab];
    });
    setActiveTabId(noteId);
  }, []);

  const closeTab = useCallback((noteId: string) => {
    setTabs(currentTabs => {
      const index = currentTabs.findIndex(t => t.noteId === noteId);
      if (index === -1) return currentTabs;

      const newTabs = currentTabs.filter(t => t.noteId !== noteId);

      // Handle navigation if closing the active tab
      if (activeTabId === noteId) {
        if (newTabs.length === 0) {
          setActiveTabId(null);
          navigate('/');
        } else if (index < newTabs.length) {
          // Activate the tab that's now at this index
          const nextTab = newTabs[index];
          setActiveTabId(nextTab.noteId);
          navigate(`/notes/${nextTab.noteId}`);
        } else {
          // Activate the last tab
          const prevTab = newTabs[newTabs.length - 1];
          setActiveTabId(prevTab.noteId);
          navigate(`/notes/${prevTab.noteId}`);
        }
      }

      return newTabs;
    });
  }, [activeTabId, navigate]);

  const setActiveTabHandler = useCallback((noteId: string) => {
    const tab = tabs.find(t => t.noteId === noteId);
    if (tab) {
      setActiveTabId(noteId);
      navigate(`/notes/${noteId}`);
    }
  }, [tabs, navigate]);

  const updateTabTitle = useCallback((noteId: string, title: string) => {
    setTabs(currentTabs =>
      currentTabs.map(tab =>
        tab.noteId === noteId ? { ...tab, title } : tab
      )
    );
  }, []);

  const updateTabNotebook = useCallback((noteId: string, notebookId: string) => {
    setTabs(currentTabs =>
      currentTabs.map(tab =>
        tab.noteId === noteId && tab.notebookId !== notebookId
          ? { ...tab, notebookId }
          : tab
      )
    );
  }, []);

  // A tab persisted before `notebookId` existed — or opened by a caller that
  // didn't know it — has no notebook, so it would render without its ancestry
  // until the note is visited. Resolve it once per tab; the fetch also warms the
  // cache NoteView reads. Failures (deleted note, offline) leave the tab as-is.
  useEffect(() => {
    const missing = tabs.filter(
      tab => !tab.notebookId && !backfilledNotebooksRef.current.has(tab.noteId)
    );

    missing.forEach(async (tab) => {
      backfilledNotebooksRef.current.add(tab.noteId);
      try {
        const note = await queryClient.fetchQuery({
          queryKey: ['note', tab.noteId],
          queryFn: () => fetchNoteById(tab.noteId),
        });
        if (note?.notebookId) {
          updateTabNotebook(tab.noteId, note.notebookId);
        }
      } catch (e) {
        console.error('Failed to resolve the notebook for a tab:', e);
      }
    });
  }, [tabs, queryClient, updateTabNotebook]);

  return (
    <TabsContext.Provider value={{
      tabs,
      activeTabId,
      openTab,
      closeTab,
      setActiveTab: setActiveTabHandler,
      updateTabTitle,
      updateTabNotebook,
    }}>
      {children}
    </TabsContext.Provider>
  );
}
