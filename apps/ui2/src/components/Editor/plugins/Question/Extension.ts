import { mergeAttributes, Node, nodeInputRule } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { Component } from './Component'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    question: {
      setQuestion: () => ReturnType
    }
  }
}

export const QuestionExtension = Node.create({
  name: 'question',

  group: 'block',

  atom: true,

  addOptions() {
    return {
      noteId: undefined as string | undefined,
    }
  },

  // The node view used to read the note id from `useParams()`, so it worked on
  // /notes/:noteId and silently no-opped anywhere else — including the task
  // description editor, where a question could be inserted but never saved.
  // Threaded through storage now, the way Dropdown and DataTable already are.
  addStorage() {
    return {
      noteId: this.options.noteId as string | undefined,
    }
  },

  // The menu hides Question without a note id; this closes the other door.
  // `qq` anywhere in the task-description draft would otherwise insert a node
  // that renders, takes what you type, and never persists it — the node view
  // needs a note to create its row against (Component.tsx guards on `noteId`).
  addInputRules() {
    if (!this.options.noteId) return []

    return [
      nodeInputRule({
        find: /qq/,
        type: this.type,
      })
    ]
  },

  // Every attribute declares its own parseHTML. Without one, TipTap runs the
  // stored string through `fromString`, which turns "42" into a Number and
  // "true"/"false" into booleans — the node view would then PATCH a non-string
  // `answer`, which QuestionEntity's @IsString() rejects.
  //
  // Declaration order is load-bearing: it fixes the rendered attribute order,
  // and associateQuestions matches /<question\squestionid="…"/ with no fallback.
  addAttributes() {
    return {
      questionId: {
        default: "",
        parseHTML: (element: HTMLElement) => element.getAttribute('questionid') ?? '',
      },
      questionContent: {
        default: "",
        parseHTML: (element: HTMLElement) => element.getAttribute('questioncontent') ?? '',
      },
      questionAnswer: {
        default: "",
        parseHTML: (element: HTMLElement) => element.getAttribute('questionanswer') ?? '',
      }
    }
  },

  draggable: true,

  parseHTML() {
    return [
      {
        tag: 'question',
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return ['question', mergeAttributes(HTMLAttributes)]
  },

  addNodeView() {
    return ReactNodeViewRenderer(Component)
  },

  addCommands() {
    return {
      setQuestion: () => ({ chain }) => {
        return chain().insertContent({
          type: 'question',
        }).run()
      },
    }
  }
})

