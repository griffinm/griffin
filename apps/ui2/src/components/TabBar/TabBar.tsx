import { useRef, useState, useEffect, useMemo } from 'react';
import { useTabsContext } from '@/providers/TabsProvider';
import { useNotebooks } from '@/hooks/useNotebooks';
import { getNotebookPathSegments, getShortNotebookPathString } from '@/utils/notebookPath';
import { Tab } from './Tab';
import { OverflowMenu } from './OverflowMenu';

const TAB_GAP = 6;
const TAB_MIN_WIDTH = 110;
const TAB_MAX_WIDTH = 210;
// Padding, gap and the close button around a tab's text column.
const TAB_CHROME_WIDTH = 42;
// Rough advance width per character at each of the tab's two text sizes.
const TITLE_CHAR_WIDTH = 6.2; // 12px
const PATH_CHAR_WIDTH = 5.2; // 10px
const OVERFLOW_BUTTON_WIDTH = 50;

/**
 * Tabs are sized by their content, so estimate each one from its text rather
 * than assuming a single width for all of them — short titles then leave room
 * for another tab instead of reserving space they never use.
 */
function estimateTabWidth(title: string, shortPath: string): number {
  const textWidth = Math.max(
    title.length * TITLE_CHAR_WIDTH,
    shortPath.length * PATH_CHAR_WIDTH,
  );
  return Math.min(
    TAB_MAX_WIDTH,
    Math.max(TAB_MIN_WIDTH, Math.ceil(textWidth) + TAB_CHROME_WIDTH),
  );
}

export function TabBar() {
  const { tabs, activeTabId, setActiveTab, closeTab } = useTabsContext();
  const { data: notebooks } = useNotebooks();
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    if (!containerRef.current) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Resolve each tab's notebook ancestry once per notebook/tab change; both the
  // tabs and the overflow menu render from it.
  const tabsWithPath = useMemo(
    () =>
      tabs.map((tab) => ({
        ...tab,
        pathSegments: getNotebookPathSegments(tab.notebookId, notebooks),
      })),
    [tabs, notebooks],
  );

  const { visibleTabs, overflowTabs } = useMemo(() => {
    const widths = tabsWithPath.map((tab) =>
      estimateTabWidth(tab.title, getShortNotebookPathString(tab.pathSegments)),
    );
    const totalWidth = widths.reduce((sum, w) => sum + w + TAB_GAP, -TAB_GAP);

    // Everything fits, so no room needs reserving for the overflow button.
    if (totalWidth <= containerWidth) {
      return { visibleTabs: tabsWithPath, overflowTabs: [] };
    }

    const availableWidth = containerWidth - OVERFLOW_BUTTON_WIDTH;
    let used = 0;
    let count = 0;
    for (const width of widths) {
      const next = used + width + (count > 0 ? TAB_GAP : 0);
      if (next > availableWidth) break;
      used = next;
      count += 1;
    }

    // Always keep at least one tab on screen, however narrow the header gets.
    const visibleCount = Math.max(1, count);
    return {
      visibleTabs: tabsWithPath.slice(0, visibleCount),
      overflowTabs: tabsWithPath.slice(visibleCount),
    };
  }, [tabsWithPath, containerWidth]);

  if (tabs.length === 0) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: TAB_GAP,
        height: '100%',
        overflow: 'hidden',
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: TAB_GAP,
          overflow: 'hidden',
          minWidth: 0,
        }}
      >
        {visibleTabs.map((tab) => (
          <Tab
            key={tab.noteId}
            noteId={tab.noteId}
            title={tab.title}
            pathSegments={tab.pathSegments}
            isActive={activeTabId === tab.noteId}
            onClick={() => setActiveTab(tab.noteId)}
            onClose={() => closeTab(tab.noteId)}
          />
        ))}
      </div>

      {overflowTabs.length > 0 && (
        <OverflowMenu
          tabs={overflowTabs}
          activeTabId={activeTabId}
          onTabClick={setActiveTab}
          onTabClose={closeTab}
        />
      )}
    </div>
  );
}
