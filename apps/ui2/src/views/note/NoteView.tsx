import { useParams, useNavigate } from 'react-router-dom';
import { Alert, Anchor, Breadcrumbs, Button, Center, Group, Loader, Text, Menu, ActionIcon, Switch } from '@mantine/core';
import { IconAlertTriangle, IconChevronRight, IconDots, IconTrash, IconCopy, IconFolderSymlink, IconShare } from '@tabler/icons-react';
import { useNote, useUpdateNote, useDeleteNote } from '@/hooks/useNotes';
import { useNotebooks } from '@/hooks/useNotebooks';
import { getNotebookPath } from '@/utils/notebookPath';
import { Editor, InsertMenu } from '@/components/Editor';
import { isEmptyNoteHtml, NEW_NOTE_TITLE } from '@/components/Editor/emptyDoc';
import { deleteNote } from '@/api/notesApi';
import { useNoteSave } from '@/hooks/useNoteSave';
import { SaveStatus } from './SaveStatus';
import { useCallback, useRef, useState, useEffect } from 'react';
import { Editor as TiptapEditor } from '@tiptap/core';
import { ConfirmationModal } from '../NoteTree/ConfirmationModal';
import { MoveNoteModal } from './MoveNoteModal';
import { ShareNoteModal } from './ShareNoteModal';
import { notifications } from '@mantine/notifications';
import { useMediaQuery } from '@mantine/hooks';
import { TagManager } from '@/components/TagManager/TagManager';
import { Tag } from '@/types/tag';
import { addTagToNote, removeTagFromNote } from '@/api/notesApi';
import { useQueryClient } from '@tanstack/react-query';
import { useTabsContext } from '@/providers/TabsProvider';
import { format } from 'date-fns';

export function NoteView() {
  const { noteId } = useParams<{ noteId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { updateTabTitle, updateTabNotebook, closeTab } = useTabsContext();
  const isMobile = useMediaQuery('(max-width: 768px)');
  const { data: note, isLoading, error } = useNote(noteId || '');
  const { data: notebooks } = useNotebooks();
  const updateNoteMutation = useUpdateNote();
  const deleteNoteMutation = useDeleteNote();
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState('');
  const [isScrolled, setIsScrolled] = useState(false);
  const [deleteModalOpened, setDeleteModalOpened] = useState(false);
  const [moveModalOpened, setMoveModalOpened] = useState(false);
  const [shareModalOpened, setShareModalOpened] = useState(false);
  // The editor lives inside <Editor>, but the Insert control renders here in the
  // title row so the field itself carries no chrome (docs/note-editing.md §4 T2 ④).
  const [editor, setEditor] = useState<TiptapEditor | null>(null);
  const editorRef = useRef<TiptapEditor | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // What the unmount cleanup needs to know, kept current by the effects below
  // because by the time it runs there is no render left to read state from.
  const draftStateRef = useRef({
    title: '',
    notebookId: '',
    isEmpty: true,
    deletedByHand: false,
  });
  const pendingDeleteRef = useRef<NodeJS.Timeout | null>(null);
  const openedTitleForNamingRef = useRef(false);
  /** The note version this editor's content was seeded from (§2.16). */
  const seededVersionRef = useRef<number | null>(null);
  const restoredDraftRef = useRef(false);
  const [conflict, setConflict] = useState<{ version: number; content: string } | null>(null);

  // Consulted immediately before every write, including the unmount flush, so a
  // note about to be deleted for being empty and unnamed is not PATCHed on its
  // way out.
  const shouldSave = useCallback(() => {
    const { title, isEmpty } = draftStateRef.current;
    return !(title === NEW_NOTE_TITLE && isEmpty);
  }, []);

  // A successful PATCH increments the same version watched by the outside-edit
  // reconciler. Accept it synchronously as this editor's own baseline so the
  // cache update cannot be mistaken for another writer (and cannot trigger a
  // document-replacing setContent that moves the cursor).
  const acceptSavedVersion = useCallback((savedNoteId: string, version: number) => {
    if (savedNoteId === noteId) seededVersionRef.current = version;
  }, [noteId]);

  const save = useNoteSave({
    noteId,
    getEditor: () => editorRef.current,
    shouldSave,
    onSavedVersion: acceptSavedVersion,
  });

  // Fed by `onUpdate` rather than `onTransaction` as §2.2 sketches it, and the
  // difference matters: `onTransaction` fires for selection changes too, which
  // would mark the note dirty every time the caret moves. `onUpdate` fires
  // exactly when `transaction.docChanged` and the transaction did not ask to be
  // ignored — which is what `setContent(html, false)` sets, so re-seeding the
  // editor from the server can never be mistaken for the user typing.
  const handleEditorUpdate = useCallback(({ editor: instance }: { editor: TiptapEditor }) => {
    // The editor is the live truth about emptiness; `note.content` only catches
    // up after a save round-trips.
    draftStateRef.current.isEmpty = instance.isEmpty;
    save.onUpdate();
  }, [save]);

  // The host needs the editor both as state (the Insert menu re-renders with
  // it) and as a ref (the save path reads it from callbacks and cleanups that
  // must not re-subscribe every time it changes).
  const handleEditorReady = useCallback((instance: TiptapEditor | null) => {
    editorRef.current = instance;
    setEditor(instance);
  }, []);

  // Sync title value when note changes
  useEffect(() => {
    if (note?.title) {
      setTitleValue(note.title);
    }
  }, [note?.title]);

  // NoteView survives navigation between notes, so everything scoped to "this
  // note" has to be reset explicitly rather than by remounting.
  useEffect(() => {
    seededVersionRef.current = null;
    restoredDraftRef.current = false;
    openedTitleForNamingRef.current = false;
    setConflict(null);
    draftStateRef.current = {
      title: '',
      notebookId: '',
      isEmpty: true,
      deletedByHand: false,
    };
  }, [noteId]);

  useEffect(() => {
    if (!note) return;
    draftStateRef.current.title = note.title;
    draftStateRef.current.notebookId = note.notebookId;
    draftStateRef.current.isEmpty = isEmptyNoteHtml(note.content);

    // The editor is seeded from whatever the first load returned, so that is
    // the version its content corresponds to.
    if (seededVersionRef.current === null) {
      seededVersionRef.current = note.version;
      save.setBaseVersion(note.version);
    }
  }, [note, save]);

  // A note arrives named "New Note" over an empty body, and until now that meant
  // a blank rectangle with the caret nowhere. Open the title for editing the
  // first time such a note loads, so the first thing you type is its name — the
  // existing focus effect selects the placeholder title, so typing replaces it.
  useEffect(() => {
    if (!note || openedTitleForNamingRef.current) return;
    openedTitleForNamingRef.current = true;
    if (note.title === NEW_NOTE_TITLE && isEmptyNoteHtml(note.content)) {
      setIsEditingTitle(true);
    }
  }, [note]);

  // Bringing the tab back is the other way an outside edit reaches you — from
  // another tab, another device, or a chat turn that finished while you were
  // away.
  //
  // §2.16 proposes hanging this off the note query's `refetchOnWindowFocus`,
  // and that turns out not to fire: React Query only refetches on focus when
  // the query is *stale*, and `useNote` sets `staleTime: 5 minutes`. The
  // reconcile below would have sat there looking correct and never running. An
  // explicit refetch of the one note actually on screen is cheap and leaves
  // every other query's caching alone.
  useEffect(() => {
    if (!noteId) return;
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      queryClient.refetchQueries({ queryKey: ['note', noteId] });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [noteId, queryClient]);

  // ── The note changed somewhere else (§2.16) ───────────────────────────────
  //
  // The AI chat renders beside this editor and its `update_note` tool replaces
  // the note's content wholesale. mui-tiptap treats `content` as initial-only
  // and `key={noteId}` pins the mount, so the editor never learned the row had
  // changed: ask the chat to edit the note you are looking at, type one
  // character, and the debounce wrote stale HTML straight over the AI's edit.
  //
  // `refetchOnWindowFocus` is what brings the new version in. `baseVersion`
  // tracks what this editor was seeded with and is advanced by our own saves,
  // so this can tell "the server moved because of us" from "the server moved
  // because something else wrote to it".
  useEffect(() => {
    if (!note || !editor) return;
    // Mid-save the cached version legitimately lags behind; wait for it.
    if (save.isSaving()) return;
    if (note.version === seededVersionRef.current) return;

    if (!save.isDirty()) {
      // Nothing local to lose: take the new content silently. `false` suppresses
      // the update event, so this re-seed is not mistaken for the user typing.
      editor.commands.setContent(note.content || '', false);
      seededVersionRef.current = note.version;
      save.setBaseVersion(note.version);
      return;
    }

    // Both sides have changes. Never resolve this automatically — one of the two
    // is about to be destroyed and only the person who wrote them knows which.
    setConflict({ version: note.version, content: note.content || '' });
  }, [note, editor, save]);

  const takeTheirs = useCallback(() => {
    if (!conflict || !editorRef.current) return;
    editorRef.current.commands.setContent(conflict.content, false);
    seededVersionRef.current = conflict.version;
    save.setBaseVersion(conflict.version);
    save.cancel();
    setConflict(null);
  }, [conflict, save]);

  const keepMine = useCallback(() => {
    if (!conflict) return;
    // Adopt their version as our base so the save is not seen as conflicting
    // again the moment it lands, then write what is on screen over it.
    seededVersionRef.current = conflict.version;
    save.setBaseVersion(conflict.version);
    save.markDirty();
    save.flush();
    setConflict(null);
  }, [conflict, save]);

  // ── Recover a burst that never reached the server ─────────────────────────
  //
  // The buffer is written before each request and cleared only by a confirmed
  // 200, so anything left behind is an edit the server never acknowledged. The
  // `baseVersion` gate is what makes restoring it safe: if the note has moved on
  // since, the buffer is stale and restoring it would write over whatever moved
  // it — including an AI-chat edit, which is exactly the shape §2.16 warns
  // about.
  useEffect(() => {
    if (!note || !editor || restoredDraftRef.current || !noteId) return;
    restoredDraftRef.current = true;

    const draft = save.readDraft(noteId);
    if (!draft) return;

    if (draft.baseVersion !== note.version || draft.html === note.content) {
      save.clearDraft(noteId);
      return;
    }

    // Recovery is the only path allowed to call setContent on a mounted note
    // editor; everything else goes through the normal save path.
    editor.commands.setContent(draft.html, false);
    save.markDirty();
    save.flush();
    notifications.show({
      title: 'Recovered unsaved changes',
      message: 'An edit that never reached the server was restored and saved.',
      color: 'blue',
    });
  }, [note, editor, noteId, save]);

  // Delete-empty-on-unmount. 67 of the 80 soft-deleted notes in the corpus are
  // under 50 characters: `/notes/new` POSTs a note as a side effect of being
  // *visited*, so every abandoned "new note" impulse left a row behind and the
  // dominant use of Delete became janitoring this flow.
  //
  // The delete is scheduled rather than run, because StrictMode's development
  // double-mount runs this cleanup and then the effect again on the same
  // instance — the timeout is cancelled on the way back in, so only a real
  // unmount lets it through. (The same double-mount is what silently destroyed
  // every inserted question node until 2026-08-03; see U-8.)
  useEffect(() => {
    if (pendingDeleteRef.current) {
      clearTimeout(pendingDeleteRef.current);
      pendingDeleteRef.current = null;
    }

    const leavingNoteId = noteId;
    return () => {
      if (!leavingNoteId) return;
      // The lint rule below guards against reading a ref in a cleanup and
      // getting something stale. Here the late read is the point: the question
      // is what the note looked like at the moment it was left, which is
      // exactly the value the rule is warning has "likely changed".
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const snapshot = { ...draftStateRef.current };

      pendingDeleteRef.current = setTimeout(() => {
        pendingDeleteRef.current = null;
        if (snapshot.deletedByHand) return;
        if (snapshot.title !== NEW_NOTE_TITLE || !snapshot.isEmpty) return;

        // Nothing to cancel here: `shouldSave` already refused to flush this
        // note on the way out, for exactly the reason it is being deleted.
        deleteNote(leavingNoteId)
          .then(() => {
            closeTab(leavingNoteId);
            queryClient.invalidateQueries({ queryKey: ['notes'] });
            if (snapshot.notebookId) {
              queryClient.invalidateQueries({
                queryKey: ['notes', 'byNotebook', snapshot.notebookId],
              });
            }
          })
          .catch(() => {
            // Janitoring an untouched note is not worth a toast, and there is no
            // longer a view to show one in.
          });
      }, 0);
    };
  }, [noteId, closeTab, queryClient]);

  // Sync tab title when note title changes
  useEffect(() => {
    if (noteId && note?.title) {
      updateTabTitle(noteId, note.title);
    }
  }, [noteId, note?.title, updateTabTitle]);

  // Keep the tab's notebook current — it feeds the ancestry line on the tab, and
  // moving the note to another notebook has to move its tab with it.
  useEffect(() => {
    if (noteId && note?.notebookId) {
      updateTabNotebook(noteId, note.notebookId);
    }
  }, [noteId, note?.notebookId, updateTabNotebook]);

  // Focus input when entering edit mode
  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [isEditingTitle]);

  // Handle saving title
  const handleSaveTitle = useCallback(async () => {
    const trimmedValue = titleValue.trim();
    if (!trimmedValue || !note || trimmedValue === note.title || !noteId) {
      setIsEditingTitle(false);
      setTitleValue(note?.title || '');
      return;
    }

    try {
      // Title only. Resending `content` from the cache is how renaming a note
      // within ~500ms of typing visibly reverted: the two saves each carried a
      // stale copy of the other's field and whichever landed second won (§2.8).
      await updateNoteMutation.mutateAsync({
        id: noteId,
        note: { title: trimmedValue },
      });
      // A named note is no longer a candidate for delete-on-unmount, and the
      // cleanup cannot wait for the query invalidation to come back.
      draftStateRef.current.title = trimmedValue;
      setIsEditingTitle(false);
    } catch (error) {
      console.error('Error updating title:', error);
      setTitleValue(note.title);
    }
  }, [titleValue, note, noteId, updateNoteMutation]);

  // Handle canceling title edit
  const handleCancelTitleEdit = useCallback(() => {
    setTitleValue(note?.title || '');
    setIsEditingTitle(false);
  }, [note?.title]);

  // Handle key press in title input
  const handleTitleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      // Enter on the title means "done naming", and the body is where you go
      // next — otherwise naming a new note leaves the caret nowhere again.
      handleSaveTitle().then(() => editor?.commands.focus('start'));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleCancelTitleEdit();
    }
  }, [handleSaveTitle, handleCancelTitleEdit, editor]);

  // Handle scroll detection
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleScroll = () => {
      setIsScrolled(container.scrollTop > 30);
    };

    container.addEventListener('scroll', handleScroll);
    return () => container.removeEventListener('scroll', handleScroll);
  }, []);

  // Handle toggling the pinned state
  const handleTogglePin = useCallback((pinned: boolean) => {
    if (!noteId || !note) return;

    updateNoteMutation.mutate({
      id: noteId,
      note: { title: note.title, pinnedAt: pinned ? new Date().toISOString() : null },
    });
  }, [noteId, note, updateNoteMutation]);

  // Handle deleting the note
  const handleDelete = async () => {
    if (!noteId || !note) return;

    // Stop the unmount cleanup from deleting a row that is already a tombstone.
    draftStateRef.current.deletedByHand = true;
    // And stop a debounce still in flight from PATCHing what we are about to
    // delete. The API refuses to update a tombstone, so this is a pointless 404
    // rather than a resurrection — but the unmount flush would fire it too.
    save.cancel();

    try {
      await deleteNoteMutation.mutateAsync({
        id: noteId,
        notebookId: note.notebookId,
      });
      setDeleteModalOpened(false);
      // Close the tab and navigate to the notebook
      closeTab(noteId);
      navigate(`/notebooks/${note.notebookId}`);
    } catch (error) {
      console.error('Error deleting note:', error);
    }
  };

  // Handle moving the note to a new notebook
  const handleMoveNote = async (newNotebookId: string) => {
    if (!noteId || !note) return;

    try {
      await updateNoteMutation.mutateAsync({
        id: noteId,
        note: {
          title: note.title,
          content: note.content,
          notebookId: newNotebookId,
        },
      });
      
      notifications.show({
        title: 'Success',
        message: 'Note moved successfully',
        color: 'green',
      });
    } catch (error) {
      console.error('Error moving note:', error);
      notifications.show({
        title: 'Error',
        message: 'Failed to move note',
        color: 'red',
      });
    }
  };

  // Handle tag changes
  const handleTagsChange = async (newTags: Tag[]) => {
    if (!noteId || !note) return;

    const originalTags = note.tags || [];
    
    // Find removed tags
    const removedTags = originalTags.filter(
      (tag) => !newTags.some((newTag) => newTag.id === tag.id)
    );
    
    // Find added tags
    const addedTags = newTags.filter(
      (tag) => !originalTags.some((origTag) => origTag.id === tag.id)
    );
    
    try {
      // Remove tags
      for (const tag of removedTags) {
        await removeTagFromNote(noteId, tag.id);
      }
      
      // Add tags
      for (const tag of addedTags) {
        await addTagToNote(noteId, tag.name);
      }
      
      // Invalidate queries to refetch note with updated tags
      await queryClient.invalidateQueries({ queryKey: ['note', noteId] });
      await queryClient.invalidateQueries({ queryKey: ['notes'] });
    } catch (error) {
      console.error('Error updating tags:', error);
      notifications.show({
        title: 'Error',
        message: 'Failed to update tags',
        color: 'red',
      });
    }
  };

  if (isLoading) {
    return (
      <Center h="100%">
        <Loader size="lg" />
      </Center>
    );
  }

  if (error || !note) {
    return (
      <Center h="100%">
        <Text c="red">Error loading note</Text>
      </Center>
    );
  }

  const notebookPath = getNotebookPath(note.notebookId, notebooks);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'auto',
        overflowX: 'hidden',
      }}
    >
      {/* Editable Title */}
      <div 
        style={{ 
          position: isScrolled ? 'sticky' : 'relative',
          top: isScrolled ? 0 : 'auto',
          background: 'var(--mantine-color-body)',
          zIndex: 50,
          padding: isScrolled ? '8px 20px' : '16px 20px 0',
          marginBottom: isScrolled ? 0 : '12px',
          borderBottom: isScrolled ? '1px solid var(--mantine-color-gray-3)' : 'none',
          transition: 'all 0.2s ease',
        }}
      >
        {/* Notebook ancestry breadcrumb */}
        {!isScrolled && notebookPath.length > 0 && (
          <Breadcrumbs
            separator={<IconChevronRight size={12} />}
            separatorMargin={4}
            style={{ flexWrap: 'wrap', rowGap: 2, marginBottom: 4 }}
          >
            {notebookPath.map((notebook) => (
              <Anchor
                key={notebook.id}
                component="button"
                type="button"
                size="xs"
                c="dimmed"
                onClick={() => navigate(`/notebooks/${notebook.id}`)}
              >
                {notebook.title || 'Untitled Notebook'}
              </Anchor>
            ))}
          </Breadcrumbs>
        )}

        {/* Title row with tags and menu */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap',
        }}>
          {isEditingTitle ? (
            <input
              ref={titleInputRef}
              type="text"
              value={titleValue}
              onChange={(e) => setTitleValue(e.target.value)}
              onBlur={handleSaveTitle}
              onKeyDown={handleTitleKeyDown}
              style={{
                flex: 1,
                minWidth: '200px',
                border: 'none',
                borderBottom: '2px solid var(--mantine-color-blue-6)',
                fontSize: isScrolled ? '18px' : '28px',
                fontWeight: '600',
                padding: '4px 0',
                outline: 'none',
                background: 'transparent',
                transition: 'font-size 0.2s ease',
              }}
            />
          ) : (
            <h1
              onClick={() => setIsEditingTitle(true)}
              style={{
                flex: 1,
                minWidth: '200px',
                // The document's own name, so it outranks every heading inside
                // it — it used to render smaller than an in-body h1.
                fontSize: isScrolled ? '18px' : '28px',
                fontWeight: '600',
                margin: 0,
                padding: '4px 0',
                cursor: 'text',
                transition: 'font-size 0.2s ease',
              }}
            >
              {note.title || 'Untitled'}
            </h1>
          )}
          
          {/* Tags Section - between title and menu on desktop, below title on mobile */}
          <div style={{ 
            flexShrink: 0,
            maxWidth: '400px',
            minWidth: '200px',
          }}>
            <TagManager 
              tags={note.tags || []} 
              onChange={handleTagsChange}
              placeholder="Add tags..."
            />
          </div>

          <SaveStatus status={save.status} onRetry={save.retry} />

          <InsertMenu editor={editor} noteId={noteId} />

          <Menu shadow="md" width={200}>
            <Menu.Target>
              <ActionIcon variant="subtle" color="gray" size="lg">
                <IconDots size={20} />
              </ActionIcon>
            </Menu.Target>

            <Menu.Dropdown>
              <Menu.Label>Note actions</Menu.Label>
              <div style={{ padding: '6px 12px' }}>
                <Switch
                  label="Pinned"
                  checked={!!note.pinnedAt}
                  onChange={(e) => handleTogglePin(e.currentTarget.checked)}
                />
              </div>
              <Menu.Divider />
              <Menu.Item
                leftSection={<IconFolderSymlink size={16} />}
                onClick={() => setMoveModalOpened(true)}
              >
                Move to notebook
              </Menu.Item>
              <Menu.Item leftSection={<IconCopy size={16} />}>
                Duplicate note
              </Menu.Item>
              <Menu.Item
                leftSection={<IconShare size={16} />}
                onClick={() => setShareModalOpened(true)}
              >
                {note.shareToken ? 'Manage share link' : 'Share note'}
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item
                color="red"
                leftSection={<IconTrash size={16} />}
                onClick={() => setDeleteModalOpened(true)}
              >
                Delete note
              </Menu.Item>
              <Menu.Divider />
              <div style={{ padding: '6px 12px' }}>
                <Text size="xs" c="dimmed">Version {note.version}</Text>
                <Text size="xs" c="dimmed">
                  Last saved {format(new Date(note.updatedAt), 'MMM d, yyyy, h:mm a')}
                </Text>
              </div>
            </Menu.Dropdown>
          </Menu>
        </div>
      </div>

      {/*
        Non-dismissible on purpose: this is the one situation where doing
        nothing loses work either way, so it stays until a choice is made.
      */}
      {conflict && (
        <Alert
          color="yellow"
          icon={<IconAlertTriangle size={18} />}
          title="This note changed elsewhere"
          style={{ margin: isMobile ? '0 0 12px' : '0 20px 12px' }}
        >
          <Text size="sm" mb="xs">
            It was edited somewhere else — most likely by the AI chat — while you
            had unsaved changes here.
          </Text>
          <Group gap="xs">
            <Button size="xs" onClick={keepMine}>
              Keep mine
            </Button>
            <Button size="xs" variant="default" onClick={takeTheirs}>
              Take theirs
            </Button>
          </Group>
        </Alert>
      )}

      <div style={{ padding: isMobile ? '0 0 20px' : '0 20px 20px', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <Editor
          key={noteId}
          value={note.content || ''}
          onUpdate={handleEditorUpdate}
          onEditorReady={handleEditorReady}
          fillHeight
          noteId={noteId}
          // Evaluated once, when the editor is created. A brand-new note has
          // its title open for naming instead, and two autofocuses in one view
          // would just race each other.
          autofocus={
            !(note.title === NEW_NOTE_TITLE && isEmptyNoteHtml(note.content))
          }
        />
      </div>

      <MoveNoteModal
        opened={moveModalOpened}
        onClose={() => setMoveModalOpened(false)}
        onSelectNotebook={handleMoveNote}
        currentNotebookId={note.notebookId}
      />

      <ShareNoteModal
        opened={shareModalOpened}
        onClose={() => setShareModalOpened(false)}
        note={note}
      />

      <ConfirmationModal
        opened={deleteModalOpened}
        onClose={() => setDeleteModalOpened(false)}
        onConfirm={handleDelete}
        title="Delete Note"
        message={`Are you sure you want to delete "${note.title || 'Untitled'}"?`}
        confirmLabel="Delete"
        isLoading={deleteNoteMutation.isPending}
      />
    </div>
  );
}
