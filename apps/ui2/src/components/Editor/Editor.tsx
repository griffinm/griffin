import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import ListKeymap from "@tiptap/extension-list-keymap";
import Placeholder from "@tiptap/extension-placeholder";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import Link from '@tiptap/extension-link';
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import { TableRow } from "@tiptap/extension-table-row";
import {
  RichTextEditor,
  TableBubbleMenu,
  TableImproved,
  LinkBubbleMenu,
  LinkBubbleMenuHandler,
  ResizableImage,
  insertImages,
  type RichTextEditorRef,
} from "mui-tiptap";
import { useRef, useCallback, useMemo, useEffect, type MouseEvent } from "react";
import { Editor as TiptapEditor, type EditorOptions } from "@tiptap/core";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { useComputedColorScheme } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { TaskExtension } from './plugins/Task/Extension';
import { QuestionExtension } from './plugins/Question/Extension';
import { PromptExtension } from './plugins/Prompt/Extension';
import { CollapsibleHeading } from './plugins/CollapsibleHeading/Extension';
import { NoteLinkExtension } from './plugins/NoteLink/Extension';
import { DropdownExtension } from './plugins/Dropdown/Extension';
import { DataTableExtension } from './plugins/DataTable/Extension';
import { BubbleToolbar } from './BubbleToolbar';
import { createMedia } from '@/api/mediaApi';
import { useOpenNote } from '@/hooks/useOpenNote';
import { isEmptyNoteHtml } from './emptyDoc';
import './styles.scss';

/**
 * Shown on an empty note. It teaches the three structures the corpus is
 * actually built out of — 5,962 list items, 2,073 checkboxes and 394 h2s — via
 * the input rules that already exist, because a typed grammar is the only kind
 * this editor's user adopts (docs/note-editing.md §1).
 *
 * This is the copy slot the `/` and `[[` grammars take over when they ship;
 * until then it must not advertise them.
 */
const DEFAULT_PLACEHOLDER =
  'Write something. Try “# ” for a heading, “- ” for a list, “[] ” for a checkbox.';

/**
 * Above this, placing the caret costs a full layout pass on a document that is
 * already expensive to parse, and the note is a reference document being opened
 * to read rather than a blank page waiting for a first sentence.
 */
const AUTOFOCUS_MAX_CHARS = 10_000;

const baseExtensions = [
  StarterKit.configure({
    heading: false, // Disable default heading, use CollapsibleHeading instead
  }),
  CollapsibleHeading.configure({
    levels: [1, 2, 3, 4, 5, 6],
  }),
  TableCell,
  TableHeader,
  TableRow,
  TaskList,
  // nested: true widens the item's content expression from `paragraph+` to
  // `paragraph block*` and binds Tab to sinkListItem (Shift-Tab is bound
  // either way). Existing flat items are already valid under the wider
  // expression, so stored HTML round-trips unchanged.
  TaskItem.configure({ nested: true }),
  // Correct Backspace/Delete joining at list boundaries — applies to bullet
  // and ordered lists too, not just checklists.
  ListKeymap,
  // Registered but never surfaced: 6 of 814 notes carry an alignment, and the
  // three toolbar buttons are gone. Keeping the extension means those notes'
  // attributes survive their next save.
  TextAlign.configure({
    types: ['heading', 'paragraph'],
  }),
  // Renders as a bare <mark>; multicolor stays off so there is one highlight
  // treatment to style in the editor, the preview and the share page.
  Highlight,
  Link.configure({
    openOnClick: false,
  }),
  LinkBubbleMenuHandler,
  TableImproved.configure({
    resizable: true,
  }),
  ResizableImage,
  TaskExtension,
  PromptExtension,
  NoteLinkExtension,
];

/**
 * Renders nothing. It exists to run effects against the editor `RichTextEditor`
 * creates internally, which is reachable only through its `children` render prop.
 *
 * This replaces the second `useEditor` this file used to call (§2.1): every note
 * open parsed its HTML twice, and the `noteId` written into that editor's storage
 * was read by nothing, because every NodeView resolves through the inner one.
 */
function EditorBridge({
  editor,
  noteId,
  onEditorReady,
}: {
  editor: TiptapEditor | null;
  noteId?: string;
  onEditorReady?: (_editor: TiptapEditor | null) => void;
}) {
  // The extensions are configured with noteId at creation and `key={noteId}`
  // remounts on note change, so this is belt-and-braces — but it is now writing
  // to the editor the NodeViews actually read.
  useEffect(() => {
    if (!editor) return;
    if (editor.storage?.dropdown) {
      editor.storage.dropdown.noteId = noteId;
    }
    if (editor.storage?.dataTable) {
      editor.storage.dataTable.noteId = noteId;
    }
    if (editor.storage?.question) {
      editor.storage.question.noteId = noteId;
    }
  }, [editor, noteId]);

  useEffect(() => {
    onEditorReady?.(editor);
    return () => onEditorReady?.(null);
  }, [editor, onEditorReady]);

  return null;
}

export function Editor({
  value,
  onChange,
  onUpdate,
  onEditorReady,
  minHeight,
  maxHeight,
  fillHeight,
  noteId,
  placeholder = DEFAULT_PLACEHOLDER,
  autofocus = false,
}: {
  value: string;
  onChange?: (_html: string) => void;
  onUpdate?: (_params: { editor: TiptapEditor }) => void;
  /**
   * Hands the live editor to the host so it can render controls outside the
   * field — NoteView's Insert menu. Called with null on unmount.
   */
  onEditorReady?: (_editor: TiptapEditor | null) => void;
  minHeight?: string | number;
  maxHeight?: string | number;
  fillHeight?: boolean;
  noteId?: string;
  placeholder?: string;
  /**
   * Opt in to placing the caret on mount. Off by default: the task modal mounts
   * this editor beside a title field that should get the focus instead, and a
   * hover preview must never steal it at all.
   */
  autofocus?: boolean;
}) {
  const rteRef = useRef<RichTextEditorRef>(null);
  const { openNote } = useOpenNote();
  const computedColorScheme = useComputedColorScheme('light');
  const isMobile = useMediaQuery('(max-width: 768px)');
  const muiTheme = useMemo(
    () => createTheme({ palette: { mode: computedColorScheme } }),
    [computedColorScheme],
  );

  // Build the extension list per editor instance so the Dropdown and DataTable
  // plugins can be configured with this note's id (needed to create their
  // backing rows).
  const extensions = useMemo(
    () => [
      ...baseExtensions,
      // The defaults are what keep this a document-level hint: `is-editor-empty`
      // is only added while the *whole* document is empty, and the stylesheet
      // keys its ::before off that class. Without it, all 2,532 stored empty
      // paragraphs would light up as you moved the caret through them.
      Placeholder.configure({
        placeholder,
        showOnlyCurrent: true,
        includeChildren: false,
      }),
      DropdownExtension.configure({ noteId }),
      DataTableExtension.configure({ noteId }),
      QuestionExtension.configure({ noteId }),
    ],
    [noteId, placeholder],
  );

  // `useEditor` reads this once, at creation. A blank note wants the caret at
  // the top; anything already written wants it at the end, where you left off.
  const autofocusPosition = useMemo(() => {
    if (!autofocus) return false;
    if (value.length > AUTOFOCUS_MAX_CHARS) return false;
    return isEmptyNoteHtml(value) ? 'start' : 'end';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autofocus]);

  const handleUpdate = () => {
    if (rteRef.current?.editor) {
      // Serialize only when someone is listening. NoteView passes onUpdate and
      // never onChange, so this used to run the full getHTML() on every
      // keystroke and throw the result away.
      if (onChange) {
        onChange(rteRef.current.editor.getHTML());
      }
      if (onUpdate) {
        onUpdate({ editor: rteRef.current.editor });
      }
    }
  };

  const fileListToImageFiles = (fileList: FileList): File[] => {
    return Array.from(fileList).filter((file) => {
      const mimeType = (file.type || "").toLowerCase();
      return mimeType.startsWith("image/");
    });
  };

  const handleNewImageFiles = useCallback(
    (files: File[], insertPosition?: number): void => {
      if (!rteRef.current?.editor || !noteId) {
        return;
      }

      const firstFile = files[0];

      // TODO: allow more than 1 file at a time
      createMedia({ file: firstFile, noteId })
        .then(media => {
          if (rteRef.current?.editor) {
            insertImages({
              images: [
                { src: media.publicUrl, alt: media.id }
              ],
              editor: rteRef.current.editor,
              position: insertPosition,
            });
          }
        })
        .catch(error => {
          console.error('Error uploading image:', error);
        });
    },
    [noteId],
  );

  /**
   * An image is stored against a note, so there is nowhere to put one until the
   * note exists. Say so instead of swallowing the paste: this editor mounts
   * note-less exactly once — in the task modal, before the task is saved — and a
   * dropped image that produces no image and no message reads as a broken app.
   */
  const warnImageNeedsNote = useCallback(() => {
    notifications.show({
      title: 'Save the task first',
      message: 'Images are stored with the description, which exists once the task is saved.',
      color: 'yellow',
    });
  }, []);

  const handlePaste: NonNullable<EditorOptions["editorProps"]["handlePaste"]> =
    useCallback(
      (_view, event, _slice) => {
        if (!event.clipboardData) {
          return false;
        }

        const pastedImageFiles = fileListToImageFiles(
          event.clipboardData.files,
        );
        if (pastedImageFiles.length > 0) {
          if (!noteId) {
            warnImageNeedsNote();
            return true;
          }
          handleNewImageFiles(pastedImageFiles);
          return true;
        }

        return false;
      },
      [handleNewImageFiles, noteId, warnImageNeedsNote],
    );

  const handleClick: NonNullable<EditorOptions["editorProps"]["handleClick"]> =
    useCallback(
      (_view, _pos, event) => {
        const target = event.target as HTMLElement | null;
        const noteLinkEl = target?.closest('[data-type="noteLink"]') as HTMLElement | null;
        if (noteLinkEl) {
          const linkedNoteId = noteLinkEl.getAttribute('data-id');
          if (linkedNoteId) {
            openNote(linkedNoteId);
            return true;
          }
        }
        return false;
      },
      [openNote],
    );

  // Focus the editor when the user clicks in the empty area of the field (below
  // the content), not just on the editable content itself. Clicks on the content
  // keep their native behavior.
  const handleEditorAreaClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const activeEditor = rteRef.current?.editor;
      if (!activeEditor) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        !target ||
        // Ignore clicks that bubble in through React's tree from portaled UI
        // rendered inside the editor (e.g. a Mantine Select dropdown in the
        // Prompt node) — their DOM lives in document.body, not the field, so
        // they would otherwise trigger focus('end') and scroll to the bottom.
        !event.currentTarget.contains(target) ||
        target.closest('.ProseMirror')
      ) {
        return;
      }
      activeEditor.commands.focus('end');
    },
    [],
  );

  const handleDrop: NonNullable<EditorOptions["editorProps"]["handleDrop"]> =
    useCallback(
      (view, event, _slice, _moved) => {
        if (!(event instanceof DragEvent) || !event.dataTransfer) {
          return false;
        }

        const imageFiles = fileListToImageFiles(event.dataTransfer.files);
        if (imageFiles.length > 0) {
          if (!noteId) {
            event.preventDefault();
            warnImageNeedsNote();
            return true;
          }

          const insertPosition = view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          })?.pos;

          handleNewImageFiles(imageFiles, insertPosition);

          event.preventDefault();
          return true;
        }

        return false;
      },
      [handleNewImageFiles, noteId, warnImageNeedsNote],
    );

  return (
    <ThemeProvider theme={muiTheme}>
      {/*
        No `renderControls`: with `controls` undefined, RichTextField skips the
        MenuBar entirely and the field is content only. Formatting moved to
        <BubbleToolbar/>; block insertion moved to <InsertMenu/> in the host's
        header (NoteView's title row).

        Do NOT add `shouldRerenderOnTransaction={false}` — LinkBubbleMenu and
        TableBubbleMenu compute their open state inline during React render with
        no transaction subscription of their own, so they go dead without it.
      */}
      <RichTextEditor
        ref={rteRef}
        onUpdate={handleUpdate}
        editorProps={{
          handleClick,
          // Registered whether or not there is a note: both handlers now explain
          // themselves when an image arrives with nowhere to go, rather than
          // being absent and letting the drop land as nothing.
          handlePaste,
          handleDrop,
        }}
        extensions={extensions}
        content={value}
        autofocus={autofocusPosition}
        RichTextFieldProps={{
          variant: "outlined",
          onClick: handleEditorAreaClick,
          // Stop mui-tiptap injecting getEditorStyles(theme) as emotion CSS.
          // It emitted `.css-HASH .ProseMirror x` (specificity 0,2,1), which
          // outranked every rule in styles.scss written as `.ProseMirror x`
          // (0,1,1) — so the app's own prose typography had been losing
          // silently for two years, most visibly `marginBlock: 0` on every
          // paragraph and heading. styles.scss now owns the prose stylesheet;
          // see the ported block there for what this turned off.
          RichTextContentProps: { disableDefaultStyles: true },
        }}
        sx={{
          ...(fillHeight && {
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            cursor: 'text',
          }),
          '& .ProseMirror': {
            minHeight: fillHeight ? 0 : (minHeight || '200px'),
            ...(fillHeight && { flex: 1 }),
            maxHeight: maxHeight,
            overflowY: 'auto',
            overflowX: 'hidden',
          },
          ...(isMobile && {
            // 5px was buying width back from a line that ran the full screen.
            // On a phone the window is already the measure, so the text can
            // have a margin to breathe in instead of sitting on the screen edge.
            '& .MuiTiptap-RichTextField-content': {
              paddingLeft: '16px',
              paddingRight: '16px',
            },
          }),
        }}
      >
        {(editor) => (
          <>
            <EditorBridge
              editor={editor}
              noteId={noteId}
              onEditorReady={onEditorReady}
            />
            {/*
              This wrapper is load-bearing, not layout. BubbleToolbar renders a
              <div> that tippy then physically relocates to `#root` (see the
              `appendTo` note there), so the node no longer sits under the parent
              React recorded for it.

              React only calls removeChild on the *top-level* host nodes of a
              deleted subtree — anything nested under one of those is dropped
              implicitly. Rendered bare, the bubble's div is exactly such a
              top-level node (a sibling of the field, not a child of it), so
              unmounting just the editor made React call
              `removeChild(fieldParent, bubbleDiv)` against a node tippy had
              already moved: "The node to be removed is not a child of this
              node", which React Router surfaces as a full-page error.

              Wrapping demotes the relocated div to a descendant. React removes
              this <div> instead — still exactly where React put it — and tippy's
              own destroy (via the plugin cleanup) disposes the popper it parked
              under `#root`, so nothing leaks.

              Only a *partial* unmount can trip this, which is why it stayed
              hidden so long: unmounting a whole page or modal removes some
              ancestor instead, and the relocated div rides along untouched. The
              case that surfaced it — the task modal tearing the editor down
              mid-close — is fixed at its source in TaskModal, so this wrapper is
              the standing guarantee rather than the cure: any host that renders
              <Editor> as a direct child of a DOM element and later swaps it out
              would hit the same crash, and this editor now has three hosts.
            */}
            <div>
              <BubbleToolbar editor={editor} />
            </div>
            <LinkBubbleMenu />
            <TableBubbleMenu />
          </>
        )}
      </RichTextEditor>
    </ThemeProvider>
  );
}
