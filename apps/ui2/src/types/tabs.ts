export interface Tab {
  noteId: string;
  title: string;
  addedAt: number;
  /**
   * Notebook the note lives in, so the tab can render its notebook ancestry.
   * Optional: tabs persisted before this field existed are backfilled on load
   * (see TabsProvider) or when the note is opened.
   */
  notebookId?: string;
}

export interface TabsState {
  tabs: Tab[];
  activeTabId: string | null;
}
