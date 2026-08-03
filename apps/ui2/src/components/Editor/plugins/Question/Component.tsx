import { NodeViewWrapper } from "@tiptap/react";
import { IconHelp, IconSquare, IconSquareCheck } from '@tabler/icons-react';
import { useEffect, useState, useRef } from "react";
import { Button, TextInput } from "@mantine/core";
import { useCreateQuestion, useNoteQuestions, useUpdateQuestion } from '@/hooks/useQuestions';
import type { NodeViewProps } from '@tiptap/react';
import type { UpdateQuestionData } from '@/api/questionsApi';

export function Component(props: NodeViewProps) {
  const { node, updateAttributes, editor } = props;
  // Read from the editor, not from the route. A task's description is a real
  // note that is edited at /tasks/:taskId, where a `noteId` route param does not
  // exist — this node used to no-op there rather than fail visibly.
  const noteId = editor.storage?.question?.noteId as string | undefined;

  // Attributes are strings by contract, but a document parsed before the
  // extension declared `parseHTML` can still be holding a coerced Number or
  // boolean. Normalise once so the PATCH body below is always a string.
  const questionId = String(node.attrs.questionId ?? '');
  const questionContent = String(node.attrs.questionContent ?? '');
  const questionAnswer = String(node.attrs.questionAnswer ?? '');

  const [editing, setEditing] = useState(questionContent === '')
  const loadingRef = useRef(false)
  const isAnswered = questionAnswer !== ''
  const createQuestionMutation = useCreateQuestion();
  const updateQuestionMutation = useUpdateQuestion();

  // The row is the source of truth: the dashboard and the questions view write
  // answers straight to it and never touch note HTML.
  const { data: noteQuestions } = useNoteQuestions(noteId);
  const row = questionId
    ? noteQuestions?.find((question) => question.id === questionId)
    : undefined;
  const hydratedRef = useRef(false)

  // Create the backing row for a freshly inserted node, then persist its id back
  // onto the node.
  //
  // Uses mutateAsync rather than mutate-with-callbacks, for the reason
  // DataTable/Component.tsx already documents: per-call callbacks are dropped
  // when the React component unmounts mid-flight, and StrictMode's double-mount
  // does exactly that on every insert. So the row was created and `questionId`
  // was never written — the node kept `questionid=""`, and the next autosave
  // then handed associateQuestions HTML with no id in it, which soft-deleted the
  // row that had just been created. Every question inserted into any note died
  // that way. A promise resolves regardless of the remount, and updateAttributes
  // belongs to the TipTap NodeView, which survives it.
  useEffect(() => {
    if (!questionId && noteId && !loadingRef.current) {
      loadingRef.current = true
      createQuestionMutation
        .mutateAsync({ noteId, data: { question: questionContent, noteId } })
        .then((question) => updateAttributes({ questionId: question.id }))
        .catch(() => {
          // Creation failed; the mutation hook already notified the user.
        })
        .finally(() => {
          loadingRef.current = false
        })
    }
  }, [questionId, questionContent, noteId]) // eslint-disable-line react-hooks/exhaustive-deps

  // U-2: nothing ever read the row back, so an answer written from the dashboard
  // left this node showing an empty box — and the next Save wrote that empty
  // string over the stored answer. Copy the row in and let it win, except while
  // the user is typing here or a save of our own is still in flight.
  useEffect(() => {
    if (!row || editing || updateQuestionMutation.isPending) {
      return;
    }
    hydratedRef.current = true
    const next: Record<string, string> = {};
    if ((row.question ?? '') !== questionContent) {
      next.questionContent = row.question ?? '';
    }
    if ((row.answer ?? '') !== questionAnswer) {
      next.questionAnswer = row.answer ?? '';
    }
    if (Object.keys(next).length === 0) {
      return;
    }
    // Deferred out of the commit phase on purpose: updateAttributes dispatches a
    // ProseMirror transaction and @tiptap/react re-renders the node view with
    // flushSync, which React refuses to do while it is already rendering.
    const timer = setTimeout(() => updateAttributes(next), 0);
    return () => clearTimeout(timer);
  }, [row, editing, updateQuestionMutation.isPending, questionContent, questionAnswer, updateAttributes])

  const handleSave = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setEditing(false)
    if (!noteId || !questionId || loadingRef.current) {
      return
    }

    const data: UpdateQuestionData = { question: questionContent };
    // Only blank the stored answer if we read it back first. An empty attribute
    // on a node that never hydrated means "we don't know what the answer is",
    // not "the user cleared it" — sending it is how U-2 destroyed 20 answers.
    if (questionAnswer !== '' || hydratedRef.current) {
      data.answer = questionAnswer;
    }

    loadingRef.current = true
    updateQuestionMutation.mutate(
      {
        noteId,
        questionId,
        data,
      },
      {
        onSettled: () => {
          loadingRef.current = false
        }
      }
    )
  }

  const renderShow = () => {
    return (
      <div
        onClick={() => setEditing(true)}
        className="transition-colors hover:bg-[var(--mantine-color-default-hover)] cursor-pointer flex-1 px-2 py-1 rounded"
      >
        <p className="text-sm">
          {questionContent}
        </p>
        {questionAnswer && (
          <p className="text-sm font-semibold mt-1">
            {questionAnswer}
          </p>
        )}
      </div>
    )
  }

  const renderEditing = () => {
    return (
      <form
        onSubmit={handleSave}
        className="flex flex-col flex-1 bg-[var(--mantine-color-default-hover)] p-3 rounded"
      >
        <div className="mb-2">
          <TextInput
            placeholder="Question"
            size="sm"
            autoFocus
            value={questionContent}
            onChange={(e) => {
              updateAttributes({
                questionContent: e.target.value
              })
            }}
          />
        </div>
        <div className="flex gap-2 items-center mb-2">
          <span className="text-sm font-medium">A:</span>
          <TextInput
            placeholder="Answer"
            size="sm"
            className="flex-1"
            value={questionAnswer}
            onChange={(e) => {
              updateAttributes({
                questionAnswer: e.target.value
              })
            }}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            size="xs"
            variant="subtle"
            onClick={() => setEditing(false)}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="xs"
            loading={updateQuestionMutation.isPending}
          >
            Save
          </Button>
        </div>
      </form>
    )
  }

  return (
    <NodeViewWrapper className="question-component">
      <div className="flex gap-2 py-1 items-start" contentEditable={false} data-drag-handle>
        <IconHelp size={20} className="text-blue-500 flex-shrink-0 mt-1" />
        {isAnswered ? (
          <IconSquareCheck size={20} className="text-green-500 flex-shrink-0 mt-1" />
        ) : (
          <IconSquare size={20} className="text-[var(--mantine-color-dimmed)] flex-shrink-0 mt-1" />
        )}
        <div className="flex flex-1">
          {editing ? renderEditing() : renderShow()}
        </div>
      </div>
    </NodeViewWrapper>
  )
}
