# The Note Editing Experience — Audit & Plan

_Generated 2026-07-31 from a 15-agent audit: 5 parallel code/data readers, 4 competitive research passes, 3 independent design proposals, 1 synthesis, 2 adversarial reviews. Every number below was measured against the live database (a refresh of production) or verified against source. Corrections applied where the adversarial reviews caught the plan being wrong — those are marked ⚠️._

---

## 0. Status

**Now:** **task descriptions are first-class notes** (see the Log). Local DB is backfilled;
**production is not** — that release needs the backfill run from a dev machine *before* the
follow-up that drops `tasks.description`, and a `/api/search/rebuild` after. `T1-2`'s data half has
already been run against **both** the local DB and **production** — but production's search index is
still the old one and must be rebuilt via `/api/search/rebuild` once that release deploys (see the
Log and docs/deployment.md).

A description can now be written **before** the task is saved (Log 2026-08-12); the create-time
editor buffers into form state and rides along on `POST /tasks`. No draft tasks were introduced.

**Agreed next:** **`T1-8`** — `note_versions`. It was pulled up the list to make everything already
shipped safe, and `T1-7` has just made that concrete: the reconcile bar asks before overwriting, but
a flush-on-hidden can still last-write-win over an outside edit the app has not refetched yet, and
today nothing can undo that. Same pass wraps the un-awaited `addNote` + four `associate*` calls in
`Promise.allSettled` (§4 T1 ⑦).

`U-2` closing means the repair script is no longer a prerequisite for `T1-3`…`T1-7`. Keep
`repair-question-answers` in `package.json` as an audit tool, but it should now always report 0.

Legend: ✅ done · 🔨 in progress · ⬜ not started · ❌ cut

> This board is the **only** place status is recorded — §2 and §4 stay a fixed audit, so nothing drifts.
> When a commit lands: set `Status`, put the short SHA + date in `Landed`, add a line to the Log, and
> move **Now** to the next ID. Keep **Now** to a single ID.

### Sequenced work

Ordered as §8. `Ref` points at the sections that specify the item.

| ID | Item | Ref | Status | Landed |
|---|---|---|---|---|
| **T1-1** | Nested checklists | §4 T1 ① | ✅ | `0b6abe8` 2026-07-31 |
| **T1-2** | Search extraction + `deletedAt` filters + preview backfill (+ `U-2` repair) | §2.10, §2.11 | ✅ | `8afe93f` 2026-07-31 |
| **T1-3** | Stylesheet commit A — `disableDefaultStyles` + faithful port | §2.3, §4 T1 ③ | ✅ | `dbc1248` 2026-09-01 |
| **T1-4** | Placeholder + autofocus + delete-empty-on-unmount | §4 T1 ② | ✅ | `62f6910` 2026-09-01 |
| **T1-5** | Stylesheet commit B — rhythm, measure, typography, dark mode | §4 T1 ③ | ✅ | `d4927f4` 2026-09-01 |
| **T1-6** | `getHTML()` one-liner, then the dirty-ref rewrite | §2.2 | ✅ | `3908e10` 2026-08-03 + `2540bbe` 2026-09-01 |
| **T1-7** | Save path: flush, maxWait, partials, status, shadow buffer **+ AI-chat reconcile** | §2.7, §2.8, §2.16, §4 T1 ⑥ | ✅ | `0e8385a` 2026-09-01 |
| **T1-8** | `note_versions` | §4 T1 ⑦ | ⬜ | — |
| **T1-9** | Collapse restore + the two guards | §2.4 | ⬜ | — |
| **T1-10** | Paste: markdown + `Mod-Shift-V` + multi-file images | §4 T1 ④ | ⬜ | — |
| **T1-11** | Block keymap + cheat sheet (same release) | §4 T1 ⑤ | ⬜ | — |
| **T1-12** | TagManager double-commit + rename/merge on `/tags` | §2.9 | ⬜ | — |
| **T2-1** | Router catch-all + `errorElement` | §4 T2 ⑤ | ⬜ | — |
| **T2-2** | `/` command menu + shared suggestion fixes | §4 T2 ① | ⬜ | — |
| **T2-3** | `[[` note search + create-on-miss | §4 T2 ② | ⬜ | — |
| **T2-4** | Toolbar retirement → bubble menu (+ Insert menu; covers `U-1`) | §4 T2 ④ | ✅ | `0760172` 2026-07-31 |
| **T2-5** | ⌘K command palette | §4 T2 ③ | ⬜ | — |
| **T2-6** | Daily notes as a resolve-or-create route | §4 T2 ⑤ | ⬜ | — |
| **T3-1** | Find-in-note on ⌘F | §4 T3 ① | ⬜ | — |
| **T3-2** | Outline pane with scroll-spy | §4 T3 ② | ⬜ | — |
| **T3-3** | One task model (covers §2.13) | §4 T3 ③ | ⬜ | — |
| **T3-4** | Backlinks at the bottom of the note (covers part of §2.14) | §4 T3 ④ | ⬜ | — |
| **T3-5** | One visual language for the custom nodes | §4 T3 ⑤ | ⬜ | — |

### Unscheduled bugs

Verified in §2 but owned by no step in §8 — tracked here so they don't fall through.

| ID | Bug | Ref | Status | Landed |
|---|---|---|---|---|
| **U-1** | Two live ProseMirror editors per mount; `MenuButtonAddImage` inserts nothing | §2.1 | ✅ via T2-4 | `0760172` 2026-07-31 |
| **U-2** | Question nodes never read their row back | §2.5 | ✅ data repaired `8afe93f`; component fixed `3908e10` | `3908e10` 2026-08-03 |
| **U-3** | The `qq` input rule eats two characters, repeatedly | §2.6 | ⬜ | — |
| **U-4** | Copying a DataTable/Dropdown shares one backing row — **blocks templates, duplicate-note, and daily notes (T2-6)** | §2.12 | ⬜ | — |
| **U-5** | Editor-created tasks never linked to their note; all 1,013 due dates fabricated | §2.13 | ⬜ partly via T3-3 | — |
| **U-6** | Deleting a note prunes nothing — 6 orphan questions haunt the dashboard | §2.14 | ⬜ partly via T3-4 | — |
| **U-7** | "Duplicate note" menu item has no `onClick` | §2.15 | ⬜ | — |
| **U-8** | Every question inserted into any note was created then immediately soft-deleted — `mutate`'s per-call callbacks are dropped by StrictMode's double-mount, so `questionId` never reached the node and `associateQuestions` pruned the new row | Log 2026-08-03 | ✅ | this release |
| **U-9** | Creating a task threw `removeChild` and blanked the app; the description typed in the last 500 ms before closing was dropped. `TaskModal` cleared `createdTaskId` on `!open`, tearing the editor down while the modal was still fading | Log 2026-08-12 | ✅ | this release |
| **U-10** | Three controls were offered in the note-less description editor that cannot work without a note row: Insert ▸ **Question** and the **`qq`** input rule both inserted a node that renders, accepts typing and never persists (`Question/Component.tsx` guards on `noteId`), and **image paste/drop** was simply unregistered, so a dropped image did nothing at all. Data table and Dropdown were already gated | Log 2026-08-12 | ✅ | this release |

### Log

_Newest first._

- **2026-09-08** — The prose measure is gone. `T1-5` capped every top-level editor block at
  `--prose-measure: 68ch`, with `pre`/`table`/`.tableWrapper`/DataTable/`hr` escaping to full width.
  Both rules and the token are removed: content now grows with the window, so the note pane's width
  is the only thing setting line length. Mobile's 16px editor padding stays — on a phone the window
  is already the measure, and the padding is what keeps text off the screen edge. `shared-note.css`
  keeps its own `48rem` centered column; that is a public document page, not the editor.
- **2026-09-03** — Routine note autosaves are silent. The transient "Saving…" / "Saved" label
  was inserted between the tag field and action menus, so its changing width made the tag field
  bounce horizontally while someone typed. The actionable **"Not saved — Retry"** failure state
  remains visible.
- **2026-09-01** — `T1-7` **saving is honest now, and the AI chat can no longer be overwritten in
  silence.** The two ship together because they have to (§2.16): the shadow buffer restores on
  "the server has not moved since", and shipping it before the reconcile would have offered to
  restore a stale draft over the assistant's edit.
  New `useNoteSave` owns the whole path. 500ms debounce **plus a 3000ms maxWait**, so continuous
  typing can no longer defer a save indefinitely — three minutes of uninterrupted typing used to
  send *zero* requests, and a reload in that window lost all of it. Flushes on unmount, on
  `visibilitychange → hidden`, and on `beforeunload` via `fetch(…, { keepalive: true, credentials:
  'include' })` — fetch and not `sendBeacon`, which cannot set `Content-Type`. Everything routes
  through one dirty-gated `runSave`, so four callers cannot produce four requests. A `shouldSave`
  predicate lets NoteView keep the unmount flush from PATCHing the note `T1-4` is about to delete
  for being empty and unnamed.
  **Failure is visible for the first time.** `useUpdateNote` had no `onError` and the app-wide
  default is `retry: false`, so a 500, an expired JWT or an offline blip dropped the burst with
  nothing on screen — while the delete path, which runs eighty times ever, had both a success and an
  error toast. Now two retries (never on a 4xx), a persistent **"Not saved — Retry"** in the title
  row, and a `griffin-note-draft:<id>` buffer written *before* each request and cleared only by a
  confirmed 200. "Saving…" appears only after 400ms in flight and "Saved" fades after 2s, so a fast
  save never flickers. Restore is gated on `baseVersion === note.version` and is the only path
  allowed to call `setContent` on a mounted note editor.
  **Partials.** Content saves send `{content}`, title saves send `{title}`. Renaming a note within
  500ms of typing used to visibly revert, because each save resent the other's field from a
  possibly-stale cache.
  Three things worth remembering:
  **① §2.16's proposed trigger does not fire.** The plan says to hang the reconcile off the note
  query's `refetchOnWindowFocus`, "already enabled" — but React Query only refetches on focus when a
  query is **stale**, and `useNote` sets `staleTime: 5 minutes`. The reconcile would have sat there
  looking correct and never running. Replaced with two real triggers: the chat's `onComplete`
  invalidates `['note']` the moment an assistant turn finishes (the same-tab case, which is the
  actual reported scenario — the drawer renders *beside* the editor, so there is no focus change to
  hang anything on), and NoteView explicitly refetches its own note when the tab becomes visible.
  **② The `setQueryData` §2.8 warns about is now safe, because the server changed.**
  `NoteService.update` returns its row through `addTagsToNotes`, so PATCH and GET are finally the
  same entity. Without that, writing the response into the cache stripped `tags` and — with a
  5-minute staleTime and `key={noteId}` preventing a remount — they stayed gone for the session.
  Invalidating alone was not enough: it left the host rendering the pre-save `version`, which is
  exactly what the reconcile reads. Covered by a test that adds a tag, types, and asserts the tag
  is still on screen after the first autosave.
  **③ A flush on `hidden` still resolves a conflict by winning it.** Switching tabs writes your
  local edit before anything has refetched, so if the assistant changed the note while you were
  away, last-write-wins and you are never asked. The chat invalidation above shrinks that window to
  almost nothing in the same-tab case, but it does not close it — `T1-8`'s `note_versions` is what
  makes it recoverable, which is a large part of why it was pulled up the list. Worth knowing rather
  than assuming the bar catches everything.
  21/21 browser checks, including both conflict branches driven end to end, plus the `T1-4`,
  `T1-5` and `T1-6` suites re-run green (43 more).

- **2026-09-01** — `T1-6` **the dirty ref, and the second host that had the same bug.** The
  one-liner landed in `3908e10`; this is the other half.
  `NoteView` now has exactly one `flushSave()`, and it is the only thing in the save path that calls
  `getHTML()` — 3.20ms on a real 23.7k-char note, 9.29ms on the 71k one, so it should happen once
  per save and not once per anything else. A `dirtyRef` gates it, which is what makes the function
  safe to call from more than one place: a save with nothing to save sends no request. That is
  precisely what `T1-7` needs, since it will call this from a flush, a maxWait, a
  `visibilitychange` and a `beforeunload`.
  **Fed by `onUpdate`, not `onTransaction` as §2.2 sketches it.** Checked against
  `@tiptap/core@2.5.7` (`dist/index.js:4280`): `transaction` is emitted for *every* dispatch, so a
  dirty flag fed from it would mark the note dirty every time the caret moved. `update` is emitted
  only when `transaction.docChanged` **and** the transaction did not set `preventUpdate` — which is
  exactly what `setContent(html, false)` sets, so re-seeding the editor from the server can never be
  mistaken for the user typing. That matters for `T1-7`'s reconcile, which re-seeds on exactly that
  path. Verified: a typing burst is one PATCH, a second burst is one more, and moving the caret
  around sends nothing at all.
  **`TaskForm` had the same defect, slightly worse.** Its draft editor called `getHTML()` into React
  state on every keystroke — serializing the whole document *and* re-rendering the modal, once per
  character — when nothing wanted the HTML until submit. It now tracks a boolean for the
  close-guard and reads the editor through a ref at submit. Verified end to end through the UI:
  creating a task with a description still posts one `POST /tasks` carrying `descriptionHtml`.
  7/7 browser checks.

- **2026-09-01** — `T1-5` **the prose gets rhythm, a measure and a scale.** Built on `T1-3`'s
  ownership transfer, so this commit is only design.
  **Rhythm.** A token layer in `index.css` (`--prose-font/size/leading/measure/space-block/
  space-section/space-after-heading/rule/code-bg/code-border/code-ink/ink-done`) with a dark
  override, then `p { margin-block: 0 var(--prose-space-block) }`, headings at
  `--prose-space-section` above and `--prose-space-after-heading` below, and leading 1.7. The 2,532
  stored empty paragraphs now read as genuine double-spacing; per §4 T1 ③ the collapse rule lives
  only in `HtmlPreview` and `shared-note.css` as `p:empty { display: none }` — in the editor it
  would apply to the paragraph the caret is in and shove the document down a line on the first
  keystroke.
  **Measure** capped at `68ch` (686px in Inter at 16px) but **not centered**: the note's title is
  left-aligned directly above the body, and centering the column would misalign a note from its own
  name. `pre`, `table`, `.tableWrapper` and the data table opt out to full width.
  **Scale** rebuilt around h2 — 24 / 20 / 17px against a note title raised from 20px to **28px/600**,
  which it should always have outranked. h4–h6 render as h3 (usage 5 / 0 / 0); all six levels stay
  registered, because narrowing `options.levels` deletes the `<h4>` parse rule and silently demotes
  stored h4s to paragraphs (§5). Mobile editor padding 5px → 16px, which the measure cap paid for.
  Three things worth remembering, two of them found by looking at a screenshot rather than by an
  assertion:
  **① `ReactNodeViewRenderer` wraps every heading in a `div.react-renderer`.** So a heading is never
  the previous *sibling* of the block below it: the `:is(h1..h6) + *` rule the plan calls for can
  never match, and is not needed — every other block starts at margin zero already. It bites in the
  other direction too: a top margin on the heading collapses straight out through that div, so
  `> :first-child { margin-block-start: 0 }` left a note that opens on a heading with 43px of dead
  space above it. Both `:first-child` and `:last-child` now reach one level further in. The same
  wrapper is why the measure's escape list keys off `.node-dataTable` and not
  `.data-table-component`.
  **② Block rhythm compounds inside a list item.** Every checkbox row carries a paragraph and a
  nested list carries its own bottom margin, and a task item's `<li>` is a flex container, so none
  of it collapses away — checklists rendered as a stack of paragraphs and the gap before a heading
  after a list was visibly wider than every other section gap. `li p`, `li p + p` and `li ul, li ol`
  are reset. Assertions were all green while this was wrong; the screenshot is what caught it.
  **③ `.collapsible-heading` was `display: inline-flex`.** The NodeViewWrapper *is* the h element,
  so every heading in every note was inline-level — part of why heading margins misbehaved, and the
  rhythm above would not have held without fixing it. Now `display: flex` with `.heading-content` at
  `flex: 0 1 auto` so the toggle still sits just after the text. Moving that toggle into the left
  gutter stays with **T3-2**: the field's left padding is 12px, which is not enough to hold a
  chevron without clipping it, and doing it here would have shifted headings twice.
  Also retokenized: a ticked checklist item's text was a hard-coded `oklch()` grey that did not flip
  with the color scheme — the same shape of bug as the code background `T1-3` caught. 18/18 browser
  checks in both schemes.

- **2026-09-01** — `T1-4` **a new note names itself, and stops leaving a corpse if you walk away.**
  Three small things that only make sense together.
  **①** `@tiptap/extension-placeholder@2.5.7` (pinned, matching the other Tiptap pins), rendered
  through the `p.is-editor-empty:first-of-type::before` rule `T1-3` ported. It is a **document**
  hint, not a per-block one: the extension only adds `is-editor-empty` while the whole document is
  empty, so none of the 2,532 stored empty paragraphs light up as the caret passes through them —
  verified by putting the caret inside one and asserting the class is absent. Copy deliberately
  teaches only grammar that exists today (`# `, `- `, `[] ` — the three structures the corpus is
  built out of); it is the slot the `/` and `[[` grammars take over, and until they ship it must not
  advertise them.
  **②** `autofocus` is opt-in per host, `'start'` on an empty note and `'end'` otherwise, skipped
  above 10,000 chars. NoteView opts in *except* for a brand-new note, where the title opens for
  editing instead — two autofocuses in one view would only race. Enter on the title now moves the
  caret into the body, so naming a note and writing it are one gesture.
  **③** Leaving a note still called "New Note" with an empty body deletes it instead of keeping it.
  This is the residue of `/notes/new` POSTing a note as a side effect of being *visited*: 67 of the
  80 soft-deleted notes are under 50 characters, and Delete had become a janitor's tool.
  Two things worth remembering:
  **① The delete is scheduled, not run.** StrictMode's dev double-mount runs the cleanup and then
  the effect again on the same instance, so a delete issued directly from the cleanup would destroy
  every new note the moment it opened. A `setTimeout(…, 0)` cancelled on the way back into the
  effect survives that; every delete case in the suite asserts the note is *still there* after
  merely opening it, precisely to catch this. It is the same double-mount that silently destroyed
  every inserted question node until 2026-08-03 (`U-8`).
  **② It only fires on a client-side route change**, because a hard navigation tears down the JS
  context before the timeout can run — which cost a red test until the suite stopped using
  `page.goto` and started clicking the breadcrumb like a person would. So closing the browser tab on
  an untouched new note still leaves the row. That is the same gap `T1-7` closes for saves with
  `visibilitychange`/`beforeunload`, and it should pick this up while it is there.
  Emptiness is judged by `isEmptyNoteHtml` (new, in `components/Editor/emptyDoc.ts`), which rejects
  by node name first — a note whose only content is a pasted screenshot, a table or a `<prompt>` is
  *not* empty, and tag-stripping cannot see attribute-borne text. 18/18 browser checks.

- **2026-09-01** — `T1-3` **the editor owns its prose stylesheet.** One prop —
  `RichTextContentProps: { disableDefaultStyles: true }` — stops mui-tiptap injecting
  `getEditorStyles(theme)`, and `Editor/styles.scss` picks up the ~29 selector groups the stored
  documents actually stand on. Scoped exactly as mui-tiptap scoped it
  (`.MuiTiptap-RichTextContent-root .ProseMirror`, not a bare `.ProseMirror`) so the chat composer
  and the DataTable's nested cell editors — which were never in that sheet's reach — render
  identically. Not ported: the collaboration caret (no such extension registered),
  `[data-type="mention"]` (NoteLink is a `span[data-type="noteLink"]` with its own pill), and the
  blockquote rail (§5 — 0 notes, a hairline is enough for a pasted one).
  **Deliberately still zero block margins.** `margin-block: 0` on headings, paragraphs and lists is
  ported *unchanged*, so this commit is a pure ownership transfer and any visual difference is a
  porting mistake rather than a design decision. Rhythm is `T1-5`'s job.
  Verified as a **diff, not an assertion**: a headless-browser probe captured computed styles and
  geometry for every ported rule in both color schemes, then the same probe was run against the
  stashed tree as a control. 38 differences, every one accounted for — Roboto→Inter on body and
  headings, MUI blue→Mantine teal on links, MUI **purple→inherited ink on inline `<code>`** across
  341 occurrences, `white-space: pre !important`→`pre-wrap` (the 75,301-char single-`<pre>` note
  stops being one horizontal scrollbar), MUI alpha overlays→Mantine border/hover tokens, and a 9px
  table-width shift that is just Inter's metrics under `table-layout: fixed`. Everything load-bearing
  held: all three checkboxes measured `beside: true` (label box ends before its text box begins, on
  the same line), heading sizes and weights byte-identical, `td > p { margin-bottom: 0 }`, the
  `.tableWrapper` `display: table` restore, and the four rules that only matter when something goes
  wrong — `.selectedCell:after`, `.column-resize-handle`, `.ProseMirror-gapcursor:after` and
  `p.is-editor-empty:first-of-type::before` — all present and correctly scoped.
  Three things worth remembering:
  **① The `pre` booby trap was real and is defused.** `styles.scss` asked for
  `background: var(--mantine-color-gray-0)`, a token with exactly one definition (`#f8f9fa`) that
  does not flip with the color scheme. It was inert only because mui-tiptap's background outranked
  it; the moment this landed it would have painted a near-white slab behind all 240 code blocks in
  dark mode. New `--prose-code-bg` / `--prose-code-border` tokens in `index.css`, with a dark
  override — measured `rgb(31,31,31)` in dark, `#f8f9fa` in light. `T1-5` grows that token group.
  **② `h6` was the one level this file never overrode**, so it had been silently living on MUI's
  `subtitle2` (0.875rem). Stated explicitly now that there is no fallback; the probe confirms 14px
  before and after. The `!important` on every other heading — the scar tissue from losing this
  specificity war — is gone.
  **③ TipTap drops an `<img>` with a `data:` URI outright**, which cost a while during verification:
  the probe's inline 1×1 PNG never appeared in the document and read as "the image rule is broken."
  A real S3 URL parses fine. Worth knowing before anyone writes an image test.

- **2026-08-13** — **Creating a task takes one Save again.** Staying open after create was
  deliberate while the description note could only exist once the task did — that first Save was
  what conjured the editor. The draft editor (below) removed the reason but not the behaviour, so
  every new task still cost two Saves and a notification that read *"You can write its description
  now"* over an editor you had just written in. `handleSubmit` now closes on both paths, which
  retires `createdTaskId` and with it `onExitTransitionEnd` — the modal no longer outlives the task
  it was bound to, so there is nothing left to clear. The `<div>` wrapper around `BubbleToolbar`
  stays: it is the standing guard for `U-9`, not a prop for this flow.
  Fallout worth knowing: the draft→bound editor swap can no longer happen (creating closes; the
  task page only ever edits an existing task), so `TaskForm`'s `restoreFocusRef` /
  `handleBoundEditorReady` caret restore is now unreachable. Left in place rather than ripped out,
  but it is dead.

- **2026-08-12** — **You can write a task's description before the task exists.** The modal used to
  say *"Save the task to start writing its description"* — a side effect of the description becoming
  a note, since `Note.taskId` means the note cannot exist until the task does.
  Rather than create a draft task (which needs a lifecycle, a cleanup sweeper and a placeholder
  title for a non-null `Task.title`), the create-time editor now writes to form state and the HTML
  is posted **with** the task. Most of the path already existed: `TasksService.create` has taken a
  third `descriptionHtml` argument since the note refactor, and the AI chat's `create_task` tool
  already used it — this adds a second caller, a `descriptionHtml` field on `NewTaskDto`, and a
  `CreateTaskData` type on the client. Deliberately **not** called `description`: `create` spreads
  its DTO into `prisma.task.create`, so that name would have written the deprecated column; it is
  destructured off before the spread. `''` collapses to `null`, so a task saved with an untouched
  editor is indistinguishable from one whose description was never opened.
  Closing with text that exists nowhere else now asks before discarding — routed through one
  `requestClose` so the footer Cancel, the header ✕, Escape and an overlay click are all guarded,
  and disarmed the moment the task is created. Saving remounts the editor bound to the new note, so
  the caret is put back at the end.
  Note that the draft→bound swap is a **partial unmount of an editor inside a live modal** — the
  exact shape that caused the crash below. It is the first feature to depend on the `<div>` wrapper
  around `BubbleToolbar`, which is why that wrapper stays.
  `U-10` fell out of building it: three controls were on offer in the note-less editor that could
  never work.

- **2026-08-12** — **Creating a task crashed the app, and the description you typed before
  closing was dropped.** Both came from one line: `TaskModal` cleared `createdTaskId` on
  `!open`. Mantine keeps a modal's children mounted through the exit transition, so that
  ran while `TaskForm` was still on screen and took `taskData` — and with it the
  description's `noteId` — out from under it.
  **①** The mounted `<Editor>` was swapped back to the "Save the task to start writing"
  placeholder mid-fade. That is a *partial* unmount, and it is the only shape that trips
  the next defect. **②** `useNoteAutosave`'s `flushOnUnmount` then ran with `noteId`
  undefined: `save` early-returns, but `flush` has already cleared the debounce timer, so
  a description typed within 500 ms of closing was silently discarded — no PATCH at all.
  Exactly the loss `flushOnUnmount` was added to prevent. Reset moved to the modal's
  `onExitTransitionEnd`, which runs after the children are gone and the flush has run.
  Only the create path was affected; opening an existing task goes through `TaskCard`'s
  own modal, which unmounts whole and never nulls its `task` prop.
  The crash itself was `BubbleToolbar`: tippy physically relocates the `<div>` TipTap's
  `BubbleMenu` renders to `#root`, so React's recorded parent for it is stale. React calls
  `removeChild` only on the *top-level* host nodes of a deleted subtree, and rendered bare
  that div is one of them (a sibling of the field) — hence
  `NotFoundError: … not a child of this node`, which React Router turns into a full-page
  "Unexpected Application Error!". Whole-tree unmounts remove an ancestor instead and never
  noticed. Wrapping it in a plain `<div>` demotes it to a descendant, so React removes the
  wrapper and tippy's own destroy disposes the popper. Kept as a standing guarantee now
  that this editor has three hosts: any host rendering `<Editor>` as a direct child of a
  DOM element and later swapping it out would hit the same crash.

- **2026-08-03** — **Task descriptions are first-class notes.** `Task.description` (a plain column
  edited by an `<Editor>` mounted with **no `noteId`**, so images, DataTables, Dropdowns and
  Questions were all dead inside it) becomes a real `Note`, joined by **`Note.taskId`**.
  The FK is deliberately on the *note* side for two reasons: every note listing then hides these
  with a plain `taskId: null` column check rather than a subquery, and `associateTasks` — which
  prunes on `Task.noteId` — can never see them, so autosaving a description can never soft-delete
  the task that owns it. `Task.noteId` is left dormant; §2.13 / `U-5` stay **open**.
  Hidden at three layers: the three `notes.service` list queries plus `tag.service` (×2),
  `notebook.service` (×2) and `questions.service.getMany`; `noteIndexWhere` (shared by both rebuild
  paths) and `SearchService.addNote` for the incremental one. Description text stays searchable **as
  the task** — `buildTaskDocument` reads the note through `extractNoteText`, and saving a
  description re-indexes its task.
  Three pre-existing bugs had to be fixed for any of it to work:
  **①** `tasks.service` indexed `existingTask`, the *pre-update* row, so no task edit was ever
  findable. **②** Task delete never de-indexed. **③** the big one — **every question inserted into
  any note was being destroyed.** `Question/Component.tsx` created its row with `mutate` +
  per-call callbacks; React Query drops those when the component unmounts mid-flight, which
  StrictMode's double-mount does on every insert, so `questionId` was never written back and the
  next autosave handed `associateQuestions` HTML with no id in it — soft-deleting the row a beat
  after creating it. Reproduced on an ordinary note, not just in the new host. Now `mutateAsync`,
  matching the comment DataTable already carries. Question also stopped reading `noteId` from
  `useParams()`, and the Insert menu now gates on `editor.storage.*.noteId` instead of the schema.
  Deleting a task soft-deletes its description note **and** prunes the note's children via a new
  `pruneNoteChildren` — the delete-time counterpart to the `associate*` helpers, which cannot touch
  a note once it is a tombstone. That is §2.14's fix applied to the new path from day one.
  Backfill: 1,079 notes created — 338 with content (158 converted from plain text to paragraphs,
  180 already HTML), 741 empty; the 894-note existing corpus untouched. `tasks.description` is
  marked **DEPRECATED and still present**: the container entrypoint runs `prisma db push` on start
  while backfills can only be run from a dev machine, so dropping it in this release would take the
  column away before production could migrate. It goes in the follow-up.

- **2026-08-03** — `U-2` **component fix** + `T1-6` **first half** (`3908e10`). The question node
  view now reads its row back through a new `GET /notes/:noteId/questions` (scoped by `userId` as
  well as `noteId`), hydrated through a `['questions', 'note', id]` React Query key so a note with
  twenty question nodes still makes one request and the existing
  `invalidateQueries(['questions'])` calls still reach it. Three things the fix turned on:
  **① The guard is "did we read the row", not "is the answer empty".** An empty answer attribute on
  a node that never hydrated means *we don't know*, so `answer` is omitted from the PATCH entirely
  and Prisma leaves the column alone. Once hydration has happened the node is authoritative, so
  clearing an answer on purpose still works — a blanket "never send empty" would have broken that.
  **② `parseHTML` was doing more than the doc predicted.** Confirmed against `@tiptap/core@2.5.7`
  (`injectExtensionAttributesToParseRule`, dist/index.js:407): `fromString` runs only when the
  attribute declares no `parseHTML`. Measured on a seeded note carrying `questionanswer="42"` —
  before the fix the node PATCHed `answer: 42` as a **Number** and the API answered **400**; after,
  a string and 200. `useUpdateQuestion` had no `onError`, so that 400 was silent; both mutations now
  raise a notification.
  **③ Hydration had to be deferred out of React's commit phase.** Calling `updateAttributes` straight
  from the effect produced `Warning: flushSync was called from inside a lifecycle method` — TipTap
  re-renders the node view with `flushSync`, which React refuses while it is already rendering. It
  now goes through a `setTimeout(…, 0)` with a `clearTimeout` cleanup.
  Verified in a headless browser against the real stack, 22 checks, and — the part worth keeping —
  the same suite was run against the **unfixed** component as a control: 10/22, with
  `stored answer survives a Save from an un-hydrated node` returning `""`. That is U-2 reproducing
  live, not a theory. Local corpus after: **0** divergent question/answer pairs, 814 notes,
  66 live questions, all throwaway users removed.
  ⚠️ One apparent divergence in the corpus is a false positive and must stay that way: question
  `04813b51` holds a raw `&` in the row and `&amp;` in the HTML. SQL cannot decode entities, but the
  DOM does, so hydration compares them equal and writes nothing. Covered by a test seeded with that
  exact shape, asserting **zero** note PATCHes — otherwise every open of that note would rewrite it.

- **2026-07-31** — `T1-2` **search extraction + filters + previews + the `U-2` repair**
  (`8afe93f`). One `extractNoteText` helper (`apps/api/src/notes/`) replaced three
  divergent implementations — and `addObject`'s note branch, the path behind `GET /search/rebuild`,
  turned out to do **no stripping at all**, so the two rebuild paths had been producing different
  indexes. `search/indexDocuments.ts` now owns both the `where` clauses and the document shapes.
  Measured on the real corpus: **+226,568 indexed chars (+20.6%)**, and a subsequence check proved
  **0 of 814 notes lose a single meaningful character** versus the old regex — the 618 that got
  *shorter* are whitespace collapse and entity decoding.
  Collections: notes 900→**814**, tasks 1080→**1013**, tags 52→**31**, questions 60→60.
  Previews: `preview IS NULL` 757→**41** (the rest are genuinely textless), max preview
  20,219→**2,359** bytes via a byte cap, and `<prompt>`/`<question>` now render their attribute text
  instead of bare markup.
  `U-2`: 20 answers across 13 notes restored — though **18 of the 20 were the literal string
  `blerg`**; only two were real content. The count overstated the stakes.
  ⚠️ **Run against production as well as locally**, at Griffin's direction: prod DB is repaired and
  backfilled, dumps taken first (`~/notes-pre-T1-2-*.sql`, `~/notes_production-pre-T1-2-*.dump`).
  **Prod's Typesense index is deliberately NOT rebuilt** — the deployed API still runs the old
  extraction, so a rebuild now would re-index the corpus wrongly. See docs/deployment.md.
  Three things worth remembering:
  **① `prisma.note.update` would have reset every timestamp in the corpus.** `notes` has no trigger
  and no column default on `updated_at`, so Prisma's `@updatedAt` is its only writer — and the
  pre-existing `backfill-note-previews.ts` used it. Running it as written would have stamped
  `updated_at = now()` on all 814 notes and destroyed the recency ordering behind `recentNotes`, the
  notebook grid and every "N days ago", unrecoverably. Both scripts now write via `$executeRaw`, and
  an `updated_at` md5 fingerprint is checked before and after; it came back byte-identical on both
  databases.
  **② `node-html-parser`'s `setAttribute` corrupts attributes you never touched.** It re-serializes
  the element's whole `rawAttrs` through a `JSON.stringify`-based quoter that deletes backslashes and
  doesn't escape `&`. Reproduced: setting only `questionanswer` turned a sibling `questioncontent` of
  `C:\tmp` into `C:<TAB>mp`. The repair therefore parses only to *read* and splices bytes to *write*,
  which also keeps `questionid` first by construction — load-bearing, since `associateQuestions`
  matches `/<question\squestionid="…"/` and has no grace window.
  **③ Decoding entities put raw `<` into the index for the first time**, and three UI sites render
  search snippets with `dangerouslySetInnerHTML`. `buildNoteDocument` re-escapes `content` (but not
  `title`, which renders as a React text child); verified in the browser that a prompt body
  containing `<img src=x onerror=alert(1)>` shows literally and executes nothing.

- **2026-07-31** — `T2-4` **toolbar retirement** (`0760172`). `renderControls`
  dropped entirely (with no `controls`, `RichTextField` renders no MenuBar at all), the five
  `plugins/*/MenuItem.tsx` deleted, `npm rm tiptap`, `@tiptap/extension-highlight` registered,
  and the dead `.MuiOutlinedInput-notchedOutline` rule removed. `Editor.tsx` is now the only
  file importing `mui-tiptap`.
  **Taken ahead of `T2-2`, against §8.** The mitigation is the one §8 itself suggests: a single
  `InsertMenu` in NoteView's title row carries block insertion for one release. Without it,
  tables would have had no insertion path whatsoever — 83 tables across 67 notes, and no input
  rule. It deletes when `/` ships. The task-description editor (`TaskForm`) gets the bubble
  only; it has no title row and its short prose doesn't need tables.
  `U-1` folded in, since dropping `renderControls` deleted `MenuButtonAddImage` — its only
  concrete breakage — and left the outer `useEditor` dead. Verified in a browser: one
  `.ProseMirror` per mount now, not two.
  Two things worth remembering, both found while verifying:
  **① tippy relocates the element it hosts, and React 18 delegates events at `#root`.** With
  tippy's default `appendTo` (`document.body`) the bubble rendered perfectly, fired *native*
  click listeners, and never ran a single React `onClick` — a silent, total handler failure
  that looks like "the button does nothing." Fixed by appending inside `#root`. The `@` popup
  is immune only because `ReactRenderer` gives it a render root of its own, so it is not a
  pattern to copy. This will bite `T2-2` if its popup is rendered from the main tree.
  **② The block picker must be a DOM child of the bubble.** `BubbleMenuPlugin`'s blur handler
  only forgives focus moving to a descendant of its element, so a portaled Mantine `Menu`
  dismisses the bubble as it opens. Hence the hand-rolled panel rather than `Menu.Sub`, which
  the title-row Insert menu *can* use because it lives outside the editor entirely.

- **2026-07-31** — `T1-1` **nested checklists** (`0b6abe8`). `TaskItem.configure({ nested: true })` +
  `@tiptap/extension-list-keymap`, plus an indent rule in each of the three renderers. The
  content-expression change is a strict widening, so no stored HTML reshapes.
  One thing worth remembering, found while checking it: inside the editor a task item's `<li>`
  carries **no `data-type` attribute** — TaskItem's NodeView builds the element by hand and only
  `renderHTML()` emits `data-type="taskItem"`. CSS written against `li[data-type="taskItem"]` works on
  the share page and note cards and silently does nothing in the editor.

---

## Contents

0. [Status](#0-status)
1. [What your usage actually says](#1-what-your-usage-actually-says)
2. [Verified bugs — fix these first](#2-verified-bugs--fix-these-first)
3. [What peer apps do that's worth stealing](#3-what-peer-apps-do-thats-worth-stealing)
4. [The plan](#4-the-plan)
5. [What to cut](#5-what-to-cut)
6. [What was considered and rejected](#6-what-was-considered-and-rejected)
7. [Corrections the review caught](#7-corrections-the-review-caught)
8. [Sequencing](#8-sequencing)

---

## 1. What your usage actually says

**The thesis, in one line: you adopt what you can type and ignore what you must click.**

`---` produced 56 horizontal rules across 28 notes with **no toolbar button at all**. Meanwhile the three features shipped as unlabeled MUI icons sit at 1 note, 2 notes, and 6 notes. That asymmetry is the whole design brief.

### Scale

| | |
|---|---|
| Live notes | 814 (80 soft-deleted) |
| Notebooks | 109 (depth 0–3; 9 / 32 / 21 / 5) |
| Cadence | 30–55 notes/month, **24 straight months** (Aug 2024 → Jul 2026) |
| Rhythm | Mon 162 · Tue 150 · Wed 137 · Thu 134 · Fri 122 · Sun 57 · Sat 52 |
| Edit hours | peak 14:00–20:00, real tail at 00:00–03:00 (16/30/33/16) |
| Note size | p10 151 · p25 363 · **p50 849** · p75 2,390 · p90 5,225 · p99 23,767 · max 75,301 chars |
| Revisits | 370 notes edited >1h after creation, 184 >1d, 82 >7d, 41 >30d |

Most notes are a screenful. The tail is long-form. These are living documents, not append-only captures.

### What you actually write with

| Feature | Notes | Occurrences | Verdict |
|---|---:|---:|---|
| `<li>` | 571 | 5,962 | **Lists are the primary unit of thought** |
| taskItem checkbox | 228 | 2,073 | #2 unit — and the only structure still growing (30 → 86 → 112 notes/yr) |
| `<h2>` | 160 | 394 | **Your de-facto section header** |
| `<code>` inline | 153 | 341 | heavy technical content |
| `<ol>` | 142 | 320 | |
| `<a href>` | 130 | 308 | prod URLs, dashboards, tickets |
| `<strong>` | 115 | 736 | |
| `<pre>` code block | 114 | 240 | **235 of 240 carry no language class** — code arrives by paste |
| `<table>` | 67 | 83 | prose tables are load-bearing |
| collapsed heading state | 61–65 | — | the custom plugin **is** used |
| `<h3>` | 48 | 136 | |
| `<h1>` | 44 | 144 | |
| `<img>` | 38 | 94 | 100% pasted PNG screenshots |
| `<hr>` | 28 | 56 | **created entirely by typing `---`** |
| `<em>` | 17 | 31 | |
| text-align | **6** | 24 | dead toolbar button |
| `<h4>` | 2 | 5 | |
| `<blockquote>` | **0** | 0 | dead toolbar button |
| `<u>` / `<s>` / h5 / h6 | **0** | 0 | dead |
| noteLink (`@` mention) | **1** | 4 | built feature, essentially unused |

### The four loudest signals

**① You have a daily-note habit and no daily-note feature.**
73 notes in "Daily Intentions", hand-titled across **four incompatible formats** — `M/D/YYYY` ×91, `Month YYYY` ×17, `Month D` ×15, `M/D/YY` ×7, `M/D` ×6, `YYYY-MM-DD` ×2. **8 carry the wrong date**: `9/25/2026` was created 2026-02-16 (221 days off), `1/12/2025` created 2026-01-12, `6/19/2026` created 2026-05-19. Plus 30 month-titled notes (Budgeting, Photo Organizer). That's a lookup key reimplemented by hand for two years, most weekdays, at five interactions per occurrence.

Honest note on the template: the "standard structure" is largely aspirational — **48 of the 73** Daily Intentions notes have zero headings. Section names are Prompts ×10, To Do ×4, Small Things ×2, then nine one-offs. Keep the default template minimal.

**② Your tag vocabulary is being corrupted by a live bug, and it fired two days ago.**
31 live tags against 21 soft-deleted fragments. `personal` sits beside `perso`, `person`, `per`, `persona`. `wilmington` beside `wil`, `wilmi`, `wilming`. `madison` beside `mad`, `madi`, `madis`. The DB timestamps are unambiguous — `personal` at 18:50:18.936, then `perso` **30ms later**; `side projects` → `side` at 39ms; `one on one` → `one` at 28ms. Every fragment is a keystroke that got committed. Last fired **2026-07-29**.

**③ 2,532 empty paragraphs across 583 of 814 notes — you are hand-restoring margins the CSS deleted.**
The single most common block in the entire corpus is an empty paragraph. It outnumbers real paragraphs at block level. 180 notes have a hand-typed `<p></p>` immediately before a heading. This isn't a habit; it's compensation. Root cause in §2.

**④ Zero keyboard shortcuts exist in the entire app.**
`useHotkeys`, `metaKey`, `ctrlKey`, `Mod+`, `addEventListener('keydown')` — **all return zero hits** across `apps/ui2/src`. TipTap's own Mod-B/I/Z and Mod-Alt-1..6 do work, and nothing in the UI says so.

### Sleeper findings

- **423 bold-only paragraphs across 98 notes** do heading duty — "Action Items:", "Run Commands:", "My Questions:", "Expectations". That's more than `<h1>` (144) + `<h3>` (136) combined. 111 of them are immediately followed by a `<ul>`. You tried the heading ladder and abandoned it below h3 because Cmd+B is one keystroke and a heading was a trip to a dropdown.
- **12.2% of all note content (241,223 chars) lives inside `<prompt content="…">` HTML attributes** — invisible to search, invisible to previews, invisible to the share renderer. Worst-affected notes are 95% / 86% / 85% attribute-share.
- **757 of 814 notes have `preview IS NULL`**, and all 57 populated values contain raw HTML. The June 2026 "better previews" release only runs `buildNotePreview` inside `NoteService.update`, and 759 notes have never been re-saved since. The entire note-card browsing path over 109 notebooks renders blank.
- **Two task models, and the market decided.** 228 notes with checkboxes (growing) vs 49 notes with `<task>` nodes and **zero note-linked tasks created in all of 2026** (last one 2025-10-16). Only 5 notes contain both. Meanwhile all 1,013 task due dates are fabricated — `Task/Component.tsx` initialises `dueDate` to `new Date()` and always sends it.
- **Built and never used:** public sharing (0 of 814 in 24 months, and the renderer can't show DataTable or Prompt content anyway), pinning (2 notes).
- **225 notes (28%) are ≤400 chars**; 211 were never re-saved. One-shot captures with no capture affordance.
- Of the 80 soft-deleted notes, **67 are under 50 chars** — the dominant use of delete is janitoring the create flow. `CreateNotePage` POSTs a note as a side effect of *visiting* `/notes/new`.

---

## 2. Verified bugs — fix these first

Every one confirmed against source. Ordered by damage.

### 2.1 Two live ProseMirror editors per mount
`Editor.tsx:127-130` calls `useEditor(...)`, and `Editor.tsx:283-291` **also** passes `extensions`/`content` to `<RichTextEditor>`, which calls `useEditor` again internally (`mui-tiptap/dist/esm/RichTextEditor.js:33`). Every note open parses the HTML twice and holds two full documents. The outer `<RichTextEditorProvider>` is shadowed and dead.

Concretely broken: `MenuButtonAddImage`'s onClick closes over the **outer** editor, so the URL prompt appears, you type a URL, and nothing is inserted. Every other control uses `useRichTextEditorContext()` and resolves correctly. The `noteId` storage effect at `:135-142` writes to the same phantom — its explanatory comment is inert, masked only by `key={noteId}`.

**Fix:** delete the outer `useEditor`, the inert storage effect, and the wrapping provider. Read the editor from `rteRef.current?.editor`. Push `noteId` into `editor.storage.*` on the **inner** editor. Delete `MenuButtonAddImage` outright — all 102 media rows carry the paste signature; zero arrived by URL.

> ⚠️ **Do NOT pass `editorDependencies`.** Both reviewers independently caught this. `@tiptap/react/dist/index.js:739-752`: a **non-empty** deps array is exactly what makes `setOptions` unreachable — it destroys and reconstructs the editor. Since the editor already exists when the effect runs, passing deps triggers a guaranteed destroy+rebuild on mount (a third full parse, ~77ms on a 71k-char doc, doubled under StrictMode). Keep deps empty; use refs for live handler values; keep `key={noteId}`.

### 2.2 `getHTML()` runs on every keystroke and is thrown away
`Editor.tsx:146` serializes the full document **before** the `if (onChange)` check on `:147`. NoteView passes only `onUpdate`, never `onChange` — so the entire serialization is discarded every keystroke, then `NoteView.tsx:58` calls `getHTML()` again in the debounce. Measured 3.20ms on a real 23.7k-char note, 9.29ms on a 71k-char doc.

**Fix:** move line 146 inside the `if (onChange)` branch. One line, zero risk, do it before anything else. Then replace the second call with a dirty ref via `onTransaction`.

### 2.3 The prose stylesheet lost a specificity war two years ago
This is the root cause of finding ③. mui-tiptap injects `getEditorStyles(theme)` as emotion CSS at `.css-HASH .ProseMirror x` (specificity 0,2,1), outranking every rule in `styles.scss` written as `.ProseMirror x` (0,1,1). You already hit this and papered over the properties you noticed — `font-weight: 600 !important` at `styles.scss:26`, `font-size: … !important` at `:73,77,81,85,89` — while bare `margin` at `:21` and `:25` silently lost.

mui-tiptap sets `marginBlockStart: 0, marginBlockEnd: 0` on both headings and paragraphs (`styles.js:82-83, 93-94`). **Every paragraph and heading in your editor renders with zero block margin.** Hence 2,532 hand-typed empty paragraphs.

Same collision: body text renders in MUI's Roboto/Helvetica instead of the app's Inter; inline code renders MUI purple in a teal app across 341 occurrences; `whiteSpace: 'pre !important'` (`styles.js:198`) defeats your `pre-wrap`, so the 75,301-char single-`<pre>` note is one enormous horizontal scrollbar.

**Fix:** `RichTextFieldProps={{ …, RichTextContentProps: { disableDefaultStyles: true } }}` — verified reachable end to end (RichTextEditor → RichTextField.js:59/89 → RichTextContent.js:17). Then own the stylesheet.

> ⚠️ **Booby trap:** `styles.scss:104` sets `pre { background-color: var(--mantine-color-gray-0) }`. That token has exactly one definition in `@mantine/core/styles.css` (`#f8f9fa`) and **does not flip with color scheme**. The rule is dead today because mui-tiptap overrides it; the moment `disableDefaultStyles` lands it wakes up and paints a near-white slab behind all 240 code blocks in dark mode. Retokenize in the same commit.

> ⚠️ **Re-estimated as `l`, not `m`, and split into two commits.** `getEditorStyles` is ~415 lines across 29 selector groups; the plan named six to port. The omissions are load-bearing: `& li > label` / `& li > div` are what make TaskItem's DOM NodeView render a checkbox *beside* its text rather than stacked — that's all 2,073 checkboxes. `& .tableWrapper`, `& .column-resize-handle`, `& .selectedCell:after` are what make 83 tables usable. `& .ProseMirror-gapcursor:after` is how you escape an atom node (Prompt/DataTable/Dropdown are all atoms). `& p.is-editor-empty:first-of-type::before` is the placeholder rule §4 depends on.
> **Commit 1:** `disableDefaultStyles` + faithful port of everything visibly depended on, zero design change. **Commit 2:** rhythm/measure/typography redesign on top.

### 2.4 Collapsed headings never restore, and a heading in a table cell hides the rest of the note
`CollapsibleHeading/Extension.ts:100-107` — `init()` returns `DecorationSet.empty` ("Always start with nothing collapsed when opening a note"), but the `collapsed` attribute round-trips correctly at `:74-88` and 19 live notes carry `data-collapsed`. So on open the node *says* collapsed, renders "Expand section", and the body is fully visible; the first click collapses nothing and a second is needed.

Separately, `findCollapsedSectionEnd` walks only `doc.child(i)` at top level while `computeHiddenDecorations` finds headings via `doc.descendants` — a heading nested in a table cell yields `headingIndex === -1` and the function returns `doc.content.size`, **hiding every block to the end of the note.** 67 notes contain tables.

> ⚠️ **Sequencing hazard.** Restoring folds makes content invisible-but-selectable on 19 notes. Cmd+A then type, or backspace at the start of the block after a collapsed heading, destroys content you can't see — and the 500ms autosave persists it half a second later, with no version history. Ship this **either** after `note_versions` **or** with two guards in the same commit: a collapsed-section widget showing child count, and an intercept on any replacing transaction covering a collapsed range (expand first, require a second keypress).

### 2.5 Question nodes never read their row back — clicking Save has already wiped 20 of 56 answers
`Question/Component.tsx` has a create-on-mount effect and an update-on-Save path but **no fetch of the question row anywhere**. Answering elsewhere (QuestionModal, dashboard card) updates only the DB row; the node still shows an empty answer box, and `handleSave` then PATCHes `answer: ''` over it.

Verified: `select count(*) from questions q join notes n on n.id=q.note_id where q.answer<>'' and n.content ~ ('questionid="'||q.id||'"[^>]*questionanswer=""')` → **20**, against 56 answered questions.

**Fix:** hydrate from the row on mount; guard `handleSave` against PATCHing empty over non-empty. Run the repair script **before** shipping any editor change that re-saves those notes — it exists now as `npm run repair-question-answers` (dry-run by default) and is idempotent, so re-running it is free.

⚠️ **Add `parseHTML` to `questionAnswer` and `questionContent` in the same change.** Neither declares one, so TipTap's `fromString` coerces the stored value: anything matching `/^[+-]?(?:\d*\.)?\d+$/` reloads as a **Number** and `"true"`/`"false"` as **booleans**. The NodeView would then PATCH a non-string `answer`, which `QuestionEntity`'s `@IsString()` rejects — and `useUpdateQuestion` has no `onError`, so that save fails silently. No answer in the corpus triggers this today (the repair script refuses to write such a value, reporting `unsafe-value`), but an answer of `42` is all it takes.

### 2.6 The `qq` input rule eats two characters, repeatedly
`Question/Extension.ts` uses `nodeInputRule({ find: /qq/ })` — unanchored. TipTap matches against the last 500 chars of the block but computes the replacement range from the **caret**, not `match.index`. Input rules don't run on paste, so a pasted `qq` anywhere in the block makes every subsequent keystroke delete two characters and insert a Question node, forever, because the original `qq` is never consumed. Damage visible: 93 question rows for 60 live nodes, 27 soft-deleted.

**Fix:** delete the rule entirely. `/question` replaces it and is actually discoverable. (Compare `Prompt/Extension.ts`, correctly anchored as `/\/prompt\s$/`.)

### 2.7 The save path has no flush, no maxWait, and no feedback
`NoteView.tsx:22` `SAVE_TIMEOUT = 500`; `debouncedUpdate` at `:52-61` is a bare trailing `setTimeout`. `updateTimeoutRef` never appears in a `useEffect` cleanup, and `beforeunload`/`visibilitychange`/`sendBeacon` return **zero hits** app-wide. **Three minutes of uninterrupted typing with no ≥500ms pause sends zero requests.** A reload in that window loses all of it silently.

The DataTable NodeView in this same repo flushes its 450ms debounce on unmount — the pattern is known, it was just never applied to the note body.

`useUpdateNote` (`useNotes.ts:46-64`) has `onSuccess` only, no `onError`, and `baseClient.ts:36` sets `mutations: { retry: false }`. A 500, an expired JWT, or an offline blip drops the burst with zero UI change. The delete path shows both success and error toasts — the operation that runs thousands of times shows nothing, the one that runs 80 times is chatty.

### 2.8 Title and body saves clobber each other
`handleSave` sends `{ title: note.title, content }` from a possibly-stale cache; `handleSaveTitle` sends `{ title: trimmedValue, content: note.content }` from the same cache. `useUpdateNote` only invalidates and never writes the response back. Rename a note within ~500ms of typing and the rename visibly reverts.

**Fix:** send partials — content saves `{content}` only, title saves `{title}` only. `UpdateDto` is already partial.

> ⚠️ **Do not `setQueryData(['note', id], data)` directly.** PATCH and GET return different shapes: `findOneForUser` runs the row through `addTagsToNotes`; `NoteService.update` returns `prisma.note.update` output with **no tag hydration**. Writing that into the cache strips `tags`, and with a 5-minute staleTime plus `key={noteId}` preventing remount, tags visibly disappear from the TagManager on first autosave and stay gone for the session. Either merge (`old => ({...old, ...data, tags: old.tags})`) or — better, one line — run `updatedNote` through `addTagsToNotes` in `NoteService.update` so both endpoints return the same entity.

### 2.9 TagManager commits two tags per Enter
`TagInput.tsx:74-83` handles Enter and calls `onEnterKey()`. `handleEnterKey` (`useTagManager.ts:109-125`) **never consults the combobox's highlighted option** — it string-compares raw input against `availableTags` and on no exact match falls through to `handleCreateTag(trimmed)`, minting a tag named exactly the half-word typed. Mantine's `useComboboxTargetProps` runs your `onKeyDown` first and then its own `clickSelectedOption()` in the same event; `preventDefault()` does not stop it. Both `onChange` calls close over the same `tags` array, so both survive the diff.

Aggravating: `availableTags` comes from a 300ms-debounced query, `selectData` is never filtered client-side, and `+ Create "<text>"` is unshifted to index 0 — the first thing ArrowDown lands on.

**Fix:** defer to Mantine when a real option is highlighted; filter `selectData` by the undebounced `searchValue`; add a prefix guard ("Did you mean *personal*?"). Separately add **rename + merge** on `/tags` — `updateTag` already supports `name` but TagsView only ever sends `{ color }`, which is why deletion has been your only cleanup tool.

### 2.10 Typesense holds the 80 soft-deleted notes — and deletes 12.2% of the corpus before storing it
`refresh-typesense.ts:92` is `prisma.note.findMany()` with no `deletedAt: null` filter. Compounding it, `notes.service.ts` `findOneForUser` and `update` both omit `deletedAt: null` (unlike `findAllForUser`/`recentNotes`/`findAllForNotebook`), so a debounce firing after a delete PATCHes the tombstone and re-indexes it permanently.

**Worse, and unscheduled by the original plan:** `search.service.ts:363` does `note.content.replace(/<[^>]*>?/gm, '')`. That regex deletes the entire opening tag of `<prompt content="…">` — **241,223 chars, 12.2% of all note content**. It equally deletes `questioncontent`/`questionanswer` (66 questions) and every DataTable row. Plus `content` is `String?` and 10 notes are empty, so it throws a TypeError inside an un-awaited async call on every save of those notes.

⌘K, `[[` note search, and backlinks are all retrieval-shaped and all downstream. **A palette that confidently fails to find your densest notes is worse than no palette.** Fix extraction with `node-html-parser` (already an apps/api dependency), add the null guard, add the `deletedAt` filters, then `npm run refresh-typesense` once.

### 2.11 The `preview` column is 757/814 NULL
See §1. One-shot backfill script beside `refresh-typesense.ts`. Ride it in the same PR as the search fix — both are "derived data was never backfilled", both are one `findMany` + loop.

### 2.12 Copying a DataTable or Dropdown into another note shares one backing row
Both dedupe plugins only look for duplicate ids **within the current document** (`DataTable/Extension.ts:109-119`, `Dropdown/Extension.ts:105-115`). Paste into a different note and the id survives: two notes mutate the same row, whose `noteId` still points at the original. When the original is next saved without the node, the associate helper soft-deletes it and the second note shows "This data table was deleted" permanently. `associateDropdownInstances` also lacks the 60s grace window `associateDataTables.ts:36` has — which is why **11 of 27 dropdown instances are already soft-deleted**.

Until fixed: keep both node types out of any template, duplicate-note, or daily-note feature.

### 2.13 Editor-created tasks are never linked to their note
`Task/Component.tsx` calls `createTask(...)` with no `noteId`, and `CreateOrUpdateTaskData` (`tasksApi.ts:33-39`) has no `noteId` field — even though `apps/api/src/tasks/dto/new.dto.ts` accepts one. `associateTasks.ts:18-24` queries `where: { noteId: note.id }`, so it can never see a task the editor created. Also: **0 of 1,013 tasks has a NULL due date** because the component initialises `dueDate` to `new Date()` and always sends it — every deadline is fabricated and rendered with an "in X days" distance.

### 2.14 Deleting a note prunes nothing
`notes.service.ts:219-232` sets `deletedAt` and nulls `shareToken` — it never calls the four `associate*` helpers. The 80 soft-deleted notes still own live Task, Question, DropdownInstance and DataTable rows. **6 live question rows are referenced by no live note** and keep appearing in the dashboard "unanswered" card with no reachable note; `associateQuestions.ts:26-30` scopes on `note: { deletedAt: null }`, so they can never be pruned by any later path. 8 of 102 media keys no longer appear in their note's HTML and are never GC'd.

### 2.15 "Duplicate note" has no onClick
`NoteView.tsx:384-386` renders the menu item with no handler, between two items that both have handlers. Wire it (it genuinely serves the copy-a-prior-note habit behind 73 daily notes) or delete it. A dead control in a six-item menu erodes trust in the other five.

### 2.16 The AI chat is a second writer to the note open on screen
`llm.service.ts:1036` defines `update_note`, whose own description says *"content is REPLACED wholesale"* — called 9 times, alongside 8 `create_note` and 15 `get_note`. `AppLayout.tsx:186` renders `<ChatDrawer renderAsSidebar>` as a flex sibling of the `<Outlet/>`, so the chat sits **beside the open editor**. mui-tiptap treats `content` as initial-only and `key={noteId}` pins it, so the editor never learns the row changed. Ask the chat to edit the note you're looking at, type one character, and the 500ms debounce PUTs stale HTML over the AI's edit.

There is a conversation in your DB titled *"Active Note Access"* whose first message is *"Can you see the active note?"* — you're already trying to use these together.

**Fix:** on the note query's `refetchOnWindowFocus` (already enabled), compare fetched `version` against what the editor was seeded with. Server newer + local clean → `setContent(fresh, false)` and re-seed. Server newer + local dirty → non-dismissible "This note changed elsewhere" bar with Keep-mine / Take-theirs. This must ship **with** the save work, not after: the local shadow buffer restores on `savedAt > note.updatedAt`, which is exactly what a chat-side write produces, so shipping the buffer first would actively offer to restore a stale draft over the AI's edit.

---

## 3. What peer apps do that's worth stealing

Studied: Notion, Obsidian, Roam, Logseq, Bear, Craft, Apple Notes, Linear, Tana, Amplenote, Reflect, Coda, Google Docs, iA Writer, Ulysses, VS Code.

### Take, ranked by fit against your corpus

| Pattern | Who does it | Why it fits *you* |
|---|---|---|
| **Tab/Shift-Tab nests checklists** | Roam, Logseq, Workflowy, Notion | 2,073 checkboxes, flat because they have no choice. One word of config. |
| **Daily note as a resolve-or-create route** | Obsidian, Roam, Logseq, Tana | 107 hand-typed dates in 4 formats, 8 of them wrong. Highest-fit finding in the entire research pass, not close. |
| **Whitespace-anchored `/` menu** | Notion, Craft, Linear, Coda | Nearly free — `@tiptap/suggestion`'s default `allowedPrefixes: [' ']` already implements the never-fire-mid-word rule, giving `apps/api` and `and/or` suppression for nothing. |
| **⌘K palette / quick switcher** | Linear, Obsidian, Notion, Bear | 814 notes and the sidebar tree renders **notebooks only** — it never lists a note. Only navigation whose cost stays flat as the corpus grows. |
| **Paste markdown → rich text** | Linear, Notion, Craft | Your most-trodden paste path (66 chat conversations, 317 Prompt nodes whose only action is copy). Currently a *half*-conversion: `**bold**` converts, `## Heading` and `- item` don't — which reads as a bug and is worse than none. |
| **Placeholder as the discoverability channel** | Notion, Craft, Linear | Cheapest item on the list, and the only place to teach the `/` and `[[` grammar. |
| **`[[` with space-tolerant search + create-on-miss** | Obsidian, Roam, Reflect | The diagnosis for 1-in-814. See below. |
| **Move-line-up/down, duplicate-line** | VS Code, Linear, Logseq | Median note is 11 blocks (p75 23), so "move up" ×3 reaches anywhere. 370 notes get reordered after creation. |
| **Bubble toolbar; retire the fixed bar** | Linear, Craft, Medium | 21 controls, 7 dead or broken, in MUI chrome inside a Mantine app. |
| **One task model — the checkbox IS the task** | Amplenote, Things, Obsidian Tasks | Both models sat in the toolbar with nothing distinguishing them and the market decided. |
| **Code blocks with a language picker + copy** | Bear, Notion, Craft | 240 code blocks, 235 with no language. 48 exceed 2,000 chars, 13 exceed 10,000. |
| **Rollover of yesterday's unfinished checkboxes** | Amplenote, Logseq, Roam | Operate on `taskItem` HTML, **not** the tasks table — the DB-backed model produced zero rows in 2026. |
| **Backlinks at the bottom of the note** | Roam, Logseq, Bear, Craft | Not a sidebar you forget exists. You pinned 2 notes and shared 0 in 24 months; hidden affordances don't get discovered here. |
| **In-note recorder with live transcript** | Apple Notes, Granola, Craft | Voice works end-to-end (19 transcriptions, 100% success, Whisper wired) but **not one transcript has ever landed in a note body** — 18 of 19 are imperative task commands. |

### Why `@` note-linking failed — four compounding, individually fixable defects

1. **No `allowSpaces`.** `@tiptap/suggestion` defaults it to `false`, so the popup dies at the first space. **607 of 814 titles contain a space** — 75% of your corpus is untypeable.
2. **Text typed after `@` filters the *action* list** (`ActionMenuList.tsx:57-58`), so `@zoning` yields "No actions". You must arrow to "Link To Note" and press Enter *before* you can type a title.
3. **`allowedPrefixes` defaults to `[' ']`**, so `@` only fires at line start or after a space.
4. **No viewport clamping** — `suggestion.ts:21-27` sets absolute left/top from the caret rect with no flip, clamp, or scroll listener on a 320px panel. Low in a long note it renders offscreen and reads as "nothing happened."

Plus `MIN_SEARCH_LENGTH = 2` and `SEARCH_TIMEOUT = 300ms` against a *local* Typesense — latency you read as "nothing happened."

This is a built, styled, click-handled feature that is **unusable rather than unloved**.

### Don't take

- **Focus mode / typewriter scrolling.** All three designers independently rejected it. Median note is 849 chars, 571 are list-dominant, 28% are sub-400-char captures. Dimming everything but the current sentence actively fights how a checklist is read. Take only the ergonomic sliver: `scrollThreshold`/`scrollMargin` `{top:120, bottom:220}` — one options object, no mode to toggle. (`top: 120` also clears the sticky title bar.)
- **Smart typography (`@tiptap/extension-typography`).** Your corpus already has 1,416 em-dashes and 122 curly apostrophes from the OS and pasted sources. The downside is specific: the emDash rule turns `--force` into an em-dash, for someone who writes CLI flags across 153 notes.
- **URL bookmark cards.** 308 anchors, and they're auth-gated internal hosts that hand an OG scraper a login page. Full-width cards would wreck a list-dense layout in a corpus with 0 blockquotes. Adds an SSRF surface, a cache table, and a scraper endpoint for near-zero payoff.
- **Hover drag handle.** Median note is 11 blocks; dragging is rarely the bottleneck. The *menu* it hosts is the value, and Alt+↑/↓ plus `/` deliver that far cheaper. On TipTap 2.5.7 the now-MIT DragHandle requires a bump to ≥2.22.0.

---

## 4. The plan

### Tier 1 — fix what hurts every day

Ranked by how many times a week each costs you a second or a thought. Nothing here rewrites stored HTML.

**1. Make checklists nest** — `xs` / high
`Editor.tsx:71` registers a bare `TaskItem`; TipTap's default is `nested: false`, which sets content to `paragraph+` and omits the `Tab: sinkListItem` binding. Change to `TaskItem.configure({ nested: true })`, add `@tiptap/extension-list-keymap@2.5.7` for correct Backspace/Delete joining at list boundaries (103 empty `<li>` across 97 notes are the residue of the current behavior), add a nested-list margin rule scoped under `.MuiTiptap-RichTextContent-root`.
`nested: true` is a strict widening of the content expression, so all 2,073 existing items round-trip unchanged. The new nested output also has to render in `buildNotePreview.ts` and `renderSharedNoteHtml.ts`.
_(Minor correction: `Shift-Tab` **is** bound today — `task-item.ts:110-126` returns it unconditionally; only `Tab` is nested-gated. The fix stands.)_

**2. Placeholder, autofocus, and a title that names itself** — `s` / high
`@tiptap/extension-placeholder` isn't installed, there's no `[data-placeholder]` rule, and no `autofocus`. New note = blank rectangle, caret nowhere, mouse required. Pin `@2.5.7`.
Document-level hint (not per-block, so the 2,532 existing empties don't flash): *"Write, or press / for commands, [[ to link a note."* `autofocus: 'start'` when empty, `'end'` otherwise, skipped above ~10,000 chars. In NoteView, set `isEditingTitle` on mount when `title === 'New Note' && !content`.
**Also:** on unmount, if the note is still `title === 'New Note'` and the doc is empty, DELETE instead of PATCH. That single branch removes the entire class of empty-note residue (67 of 80 deletions).

**3. Own the prose stylesheet** — `l` / transformative — **two commits, see §2.3**
Token layer in `index.css` (`--prose-font/size/leading/measure/space-block/space-section/rule/code-ink/code-bg/ink-done`) with a dark-scheme override. Rhythm: `p { margin-block: 0 var(--prose-space-block) }`, headings at `--prose-space-section` above / `--prose-space-after-heading` below, `:is(h1,h2,h3) + * { margin-block-start: 0 }`. Measure capped at `68ch` and centered, with `pre`/`table`/`.tableWrapper`/DataTable escaping to full width. `pre` restored to `pre-wrap` with a `26em` fold and a `[data-expanded]` escape (excluded under `@media print`). Heading scale rebuilt around **H2 as the real section header**; raise the note title to 28px/600 (it's the document's name and currently renders *smaller* than an in-body h1).

> ⚠️ **The empty-paragraph collapse rule needs care.** `> p:has(> br.ProseMirror-trailingBreak:only-child) { margin-block-end: 0 }` is correct for *rendering* the 2,532 existing empties (and the `:has()` detail is sharp — ProseMirror renders an empty textblock as `<p><br class="ProseMirror-trailingBreak"></p>`, so `:empty` alone won't match). But in the editor it applies to the paragraph the caret is in: press Enter, type one character, and everything below jumps ~12px. `p.empty → p.empty` is the top block bigram in your corpus, so that fires constantly.
> **Options:** scope the collapse to *runs* (`p.is-empty + p.is-empty`), or apply it only when the editor is unfocused, or — simplest — apply it only in `HtmlPreview`/share/read-only rendering and accept the gaps while editing. The jump is easiest to see by holding Enter and typing, not by opening one of the 74 notes with 4+ consecutive empties.

**4. Paste intelligence** — `l` / high — **ship the 80% first**
`clipboardTextParser` + `markdown-it` (`{ html: false }` — mandatory, or a paste can smuggle tags into content that later renders on the public share page) + a conservative sniff (`/^\s*(#{1,6}\s|[-*+]\s|\d+\.\s|```|\|.*\|)/m`) + a 200KB cap + `Mod-Shift-V` plain-paste escape via one-shot plugin state. Plus two-line image wins: loop over all files instead of `files[0]` (the `// TODO` at `Editor.tsx:171`), and replace the bare `console.error` with a Mantine notification.
⚠️ `markdown-it` is **14.1.0** and transitive — `npm i markdown-it@^14.1.0 @types/markdown-it` explicitly (15.x has a different default preset surface).
**Hold for a later item:** upload-placeholder decorations, the VS Code/terminal code-block sniffer (highest false-positive risk for someone who pastes shell transcripts constantly), and remote-image interception.
**Do NOT build a Word/Google-Docs sanitizer** — the corpus is provably clean: zero hits across all 814 notes for `mso-`, `MsoNormal`, `docs-internal-guid`, `Apple-*`, inline `font-family`, inline `color:`, `[object Object]`.

**5. The block keymap no toolbar can serve** — `m` / high
New `plugins/BlockKeymap/Extension.ts`: `Alt-↑/↓` block move (aliased to `Mod-Shift-↑/↓` for macOS layouts where Alt+Arrow is word nav) as a single `tr.delete()` + `tr.insert()` so repeats compose and one Cmd+Z undoes one step; `Mod-Shift-D` duplicate; `Backspace → undoInputRule()` returning false when no rule fired; `Mod-Shift-9` toggleTaskList; `Mod-Shift-P/Q` for Prompt/Question. Configure `history: { newGroupDelay: 1000, depth: 200 }` — currently 500ms, accidentally coupled to `SAVE_TIMEOUT`.
**Ship the cheat sheet in the same release.** `?` outside a text field opens a modal listing every binding *including the ones TipTap already gave you and nobody knew about*. Discovery is half the feature; an invisible hotkey layer joins noteLink in the unused pile.
_Invariant to write into `docs/editor-plugins.md`: any command changing more than one node builds a single `tr` and dispatches once._

**6. Make saving visibly honest** — `m` / high
Extract `useNoteSave.ts` → `{ status, lastSavedAt, flush, retry }`. 500ms trailing debounce **plus 3000ms maxWait**. Serialize once per save via a dirty ref fed by `onTransaction`. Flush on unmount cleanup, on `visibilitychange → hidden`, and on `beforeunload` via `fetch(..., { keepalive: true, credentials: 'include' })` — `sendBeacon` can't set headers, so verify against the cookie-JWT setup. Clear the pending timeout in `handleDelete` so a debounce can't fire against a tombstone. Partials for title vs content. `onError` + `retry: 2`.
Status line in the title row with `role="status"`: nothing while dirty; dimmed "Saving…" only after 400ms in flight; "Saved" fading after 2s; red **"Not saved — Retry"** as the only persistent state.
Local shadow buffer at `griffin-note-draft:<id>` with `{html, savedAt, baseVersion}`, cleared only on a confirmed 200, swept after 7 days. **Gate the restore on `baseVersion === note.version`** (§2.16). Restore calls `setContent(html, false)` then marks dirty and flushes once — and recovery is the *only* path allowed to call `setContent` on a mounted note editor.

**7. `note_versions`** — `m` / high — **pulled up from Tier 3**
The original plan put this last and argued it "makes everything already shipped safe in retrospect." Retrospect is the problem. `model NoteVersion { id, noteId, title, content, createdAt, reason, @@index([noteId, createdAt]) }`. Checkpoint the *previous* content on a content save when the newest row is >5 min old — so 501 debounce saves become ~a dozen rows — and unconditionally before any bulk mutation. Keep newest 50 per note. Restore writes through the normal save path so it becomes the newest checkpoint rather than destroying history. `Version 501` in the note menu becomes a link instead of a lie.
Same pass: wrap the un-awaited `searchService.addNote` + four `associate*` calls (`notes.service.ts:179-183`) in `Promise.allSettled` with logging.

### Tier 2 — one typed grammar, and a real key for the daily ritual

**1. A `/` command menu** — `m` / transformative
Second `Suggestion` with `char: '/'`, its own `PluginKey`, `allowSpaces: false`, default `allowedPrefixes: [' ']`, and an `allow` guard rejecting `codeBlock` and `spec.code` parents.
**Hard-ordered by measured usage, not alphabetically:** Checklist (2,073) → Bullet list (5,962) → Heading 2 (394) → Code block (240) → Prompt (317) → Divider (56) → Table (83) → Heading 3 (136) → Numbered list (320) → Heading 1 (144) → Question → Fold all / Unfold all → *then* Data table and Dropdown at the bottom. Aliases matched prefix-first (`prompt→llm/ai/ask`, `checklist→todo/task/checkbox`, `divider→hr/rule/---`). MRU in localStorage floating the last three into a "Recent" group. Reuse `NoteLink/MenuPrimitives.tsx` — no new UI kit.

**Three shared suggestion fixes in the same PR**, applied to both menus:
- Escape currently sets `display:none` while leaving plugin state active, so it keeps swallowing arrows and Enter. Return `true` and park the dismissed range in plugin state.
- `ActionMenuList.tsx:68-69` returns false on an empty list, so Enter falls through and inserts a newline while the popup is logically open.
- Replace hand-rolled positioning with `@floating-ui/dom` (present in node_modules, **declare it explicitly**) `computePosition` + `flip()` + `shift({padding:8})` + `autoUpdate`.

> ⚠️ **Gate items on capability, not schema.** The original plan said to copy `AtMenuList.tsx:61-63`'s `!!editor.schema.nodes[...]` check — but that's a bug the audit itself reported. `Editor.tsx:118-125` *always* registers Dropdown and DataTable (only their toolbar buttons are noteId-gated), and `TaskForm.tsx:74-79` mounts `<Editor>` with **no noteId**. So the schema check passes in the task-description editor and offers nodes that can never create a backing row. Filter on `!!editor.storage.dropdown?.noteId` instead; keep the schema check only for reduced editors (DataTable cells). Fix `AtMenuList` the same way in the same PR.

⚠️ **Also delete the `/prompt ` input rule** (`Prompt/Extension.ts:22-28`) in this PR. With a `/` suggestion at `allowSpaces: false`, typing `/prompt` opens the menu with Prompt highlighted; pressing Space closes it and *then* fires the input rule, inserting the node by a second invisible path with different range math.

**2. `[[` note search that actually finds a note** — `m` / high
Second Suggestion in `NoteLink/Extension.ts` with its own `PluginKey` and a **custom `findSuggestionMatch`** — the built-in matcher can't express a two-char trigger or tolerate spaces: `/\[\[([^\]]*)$/`. Renders `NoteLinkList` **directly**, skipping `ActionMenuList`. `MIN_SEARCH_LENGTH` 2→1, `SEARCH_TIMEOUT` 300ms→120ms. Append a **`Create note "<query>"`** row targeting the *current* note's notebook (not the default, or new notes scatter into "General", already the de-facto inbox at 97 notes). Remove the stage-1 query filter from `@` so it becomes a fixed action palette that can't filter itself empty. Add a `nodePasteRule` for `https?://…/notes/<uuid>` — `NoteLinkList.tsx:17` already carries the regex, it just only runs inside the popup.
Suppress inside code blocks and inline code — you write `[[` in shell conditionals.

**3. ⌘K command palette** — `m` / high — after §2.10, or it can't find your densest notes
`@mantine/spotlight` is **not** installed (node_modules/@mantine has core, dates, hooks, notifications, store only); either add it or build ~150 lines over the existing `searchApi`. Mount `useHotkeys` from `@mantine/hooks` in AppLayout: `mod+K` palette, `mod+Shift+K` new note, `mod+[`/`mod+]` history, `mod+E` rename.
Every row opens through `useOpenNote` so the tab strip stays consistent — which also fixes the two paths that bypass it today (`TagsView`'s bare `navigate(...)` and `ChatNoteCard`'s `window.location.href` full page reload). Add Up/Down/Enter/Escape to `Search.tsx` regardless (it has **no key handling whatsoever** today). Show a **⌘K chip** on the Topbar box — without it the palette joins noteLink in the built-but-unused pile.
⚠️ First global keydown listener in the codebase: guard every non-Mod binding on `!event.target.closest('.ProseMirror, input, textarea, [contenteditable]')`. `mod+K` is browser-native in Firefox and "insert link" in most editors — resolve contextually (non-empty selection in a focused editor → link bubble; otherwise palette) and `preventDefault` explicitly. Restore focus to the prior `activeElement` on Escape.

**4. Retire the 21-control toolbar for a five-item bubble** — `m` / high — after 1, 2 and the cheat sheet
Pass no `renderControls`. Build `BubbleToolbar.tsx` with Bold / Inline code / Link / Highlight / **Turn into** (showing active state — `MenuSelectHeading` is currently the only way to *see* the current block type). Register `@tiptap/extension-highlight` (in `package.json:46` with **zero imports**). Delete the five `plugins/*/MenuItem.tsx` files — 166 lines and the only mui-tiptap imports anywhere outside `Editor.tsx`, so this is also the first real step toward dropping the wrapper. `npm rm tiptap` (the dead v1 package at `package.json:90`).

> ⚠️ **Do NOT pass `shouldRerenderOnTransaction={false}`.** Both reviewers caught this independently. `mui-tiptap/dist/esm/TableBubbleMenu.js:97` computes `open: isEditorFocusedDebounced && editor.isActive("table")` **inline during React render** — it has no transaction subscription of its own. Same shape in `LinkBubbleMenu`. They stay reactive *only* because the flag forces the parent to re-render. Turn it off and the table bubble never opens when the caret enters a table (83 tables in 67 notes, and it's your table-editing UI), and the link bubble shows stale text. A `shouldShow`-computed BubbleToolbar would be dead on arrival too.
> Retiring 21 MUI controls already removes the expensive part. If per-transaction render still shows in a profile, subscribe each bubble via `useEditorState` (present in @tiptap/react 2.5.7) **first**, then flip the flag as a separate measured change. The real cost, incidentally, is bigger than the toolbar: @tiptap/react renders NodeViews as portals into the host tree, so every transaction re-renders every live NodeView — up to 317 Prompt components.

**5. Daily notes as a resolve-or-create route** — `xl` / transformative
Schema: `dailyDate DateTime? @db.Date` on `Note` with `@@unique([notebookId, dailyDate])` (notebook-scoped so Daily Intentions and monthly Budgeting notes coexist), plus `dailyTemplateHtml` and `isDailyNotebook` on `Notebook`. Service: `resolveDaily(dateStr, userId)` = findFirst-or-create, seeded from the template with dayjs-interpolated `{{date:M/D/YYYY}}` / `{{yesterday}}` and a `<span data-cursor="1">` sentinel the client locates, selects, and deletes. Routes `/daily` (resolves today, `navigate(..., {replace: true})`) and `/daily/:date`, rendering `NoteView` unchanged. ⌘⇧D. Sidebar `<Calendar renderDay>` from `@mantine/dates` (already a dependency) with dots on days that have notes. Rollover parses the previous daily note server-side with `node-html-parser`, selecting `li[data-checked="false"]` inside `ul[data-type="taskList"]` — **operate on taskItem HTML, not the tasks table** — and renders as a dismissible Alert. Never inserts on its own.
Backfill script with strict multi-format dayjs parsing, **logging and skipping** the 8 title/created-at mismatches rather than guessing.

> ⚠️ **Router hardening comes first.** `AppRouter.tsx` builds a flat `urls.map(...)` array with **no `path: '*'` and no `errorElement`**, so `/daily/2026-13-99` renders React Router's raw unstyled error screen with no way back. Add the catch-all first.
> ⚠️ Resolve `getUrl()` **inside the component at render time**, never at module top level — the known `urls.tsx` TDZ / circular-import hazard.
> ⚠️ The template must contain **no** `dataTable` or `dropdown` nodes until §2.12 is fixed, or every daily note clones a shared backing row that the previous day's next save soft-deletes.
> ⚠️ Create on **first keystroke**, not on navigation — otherwise you manufacture an empty note for every day you open `/daily` and walk away, which is exactly the `CreateNotePage` pattern that produced 67 sub-50-char deletions.

### Tier 3 — depth for the long tail

**1. Find-in-note on ⌘F** — `s` / medium
85 notes exceed 5,000 chars and **38 of them have zero headings** — an outline is empty for nearly half the long tail. Browser ⌘F can't see anything the collapse plugin hides via decorations, which §2.4 makes strictly worse. Vendor `@sereneinserenade/tiptap-search-and-replace` (MIT, ~200 lines) rather than depending on it. The one thing nothing off-the-shelf provides: expand a collapsed section before scrolling to a match inside it. Debounce ~150ms, cap ~500 matches. **Omit Replace in v1.**

**2. Outline pane with scroll-spy** — `m` / medium
Walk `doc.descendants` for headings **plus the 423 bold-only paragraphs** (`childCount === 1 && firstChild.isText && marks.some(bold)` — exact, unlike a `:has(> strong:only-child)` CSS shortcut which would falsely match "Note: some trailing prose"). Don't install `@tiptap/extension-table-of-contents` — ~40 lines here and no licensing question. Scroll-spy via one `IntersectionObserver` with `rootMargin: '0px 0px -70% 0px'`. Fold-all / unfold-all as slash commands and `Mod-Shift-[` / `]`, batched into one transaction. Move the collapse chevron out of the text flow into the left gutter (`.collapsible-heading` is currently `display: inline-flex`, which makes every heading inline-level and is part of why heading margins misbehave — land it with the Tier 1 rhythm work or headings shift twice). **Never auto-convert the bold paragraphs** — hover "H2" chip, one at a time.

**3. One task model** — `l` / medium
`TaskItem.extend()` with a nullable `taskId` attribute. `Mod-Shift-Enter` (or a hover chip) opens a due-date/priority popover; confirming creates a real Task row linked to the note. Ticking the checkbox completes it in both places. Unpromoted checkboxes stay plain forever; **nothing is auto-promoted**. The `<task>` node stops being creatable but still renders (192 legacy nodes in 49 notes), each with a one-click "Convert to checkbox".
⚠️ The 60-second `createdAt` grace window in `associateTasks` is **mandatory** or the first save after insertion prunes the row it just created. Paste-dedupe is equally mandatory (Task and Question have none today, unlike Dropdown and DataTable).

**4. Backlinks at the bottom of the note** — `m` / medium — worth doing once `[[` has been live long enough to accumulate links; before that it renders empty on 813 notes and reads as broken.
`model NoteLink { fromNoteId, toNoteId, @@unique, @@index([toNoteId]) }`, an `associateNoteLinks.ts` following the existing four helpers (inside the `Promise.allSettled` wrapper, not fire-and-forget), `GET /notes/:id/backlinks`, rendered at the **bottom of the note, always expanded** — not a side panel.
⚠️ `NoteService.delete` prunes nothing (§2.14) — add cleanup there in the same change.

**5. One visual language for the custom nodes** — `m` / low
Seven plugins built at different times read as four products stacked in one document. DataTable is the refined one (11px tracked uppercase headers, hairline card, hover-revealed affordances, all tokenized). Prompt — the most-used custom node at **317 instances in 71 notes** — is the opposite: `text-2xl` (24px) header with emoji status glyphs and a static `gray-3` border, so a prompt title renders at the same size as an in-body `<h2>` and competes with the document's own section headers.
Generalize DataTable's language into one `.node-block` primitive: hairline border, 8px radius, 2px left rail carrying the node's semantic, faint tinted background, 11px uppercase eyebrow header, actions at `opacity: 0` revealed on `:hover, :focus-within` (include `:focus-visible` — retiring the toolbar removes the only tab-navigable affordance). Unify prose links, note-link pills, and dropdown pills on one accent token — there are currently four accent systems in one paragraph and the app's declared primary is teal.
Extract the duplicated `.note-link-pill` block — hand-maintained in both `Editor/styles.scss` and `HtmlPreview/styles.css` with a "Kept in sync" comment, **and already drifted** (gray-0 in one, gray-1 in the other).

---

## 5. What to cut

Justified by measured usage.

- **The three alignment buttons.** 6 of 814 notes (0.7%). Delete the buttons; **keep the `TextAlign` extension registered** so those 6 notes' attributes survive their next save.
- **H4/H5/H6 from the *offer surface*.** Usage is 5 / 0 / 0.
  > ⚠️ **Do not change `levels` to `[1,2,3]`.** `@tiptap/extension-heading` derives `parseHTML()` from `this.options.levels`, so with `[1,2,3]` there is no parse rule for `h4` — existing `<h4>` elements are silently demoted to paragraphs and written back as `<p>` on the next save. In a plan whose headline finding is "the editor silently destroys node state," that quietly adds another instance. Keep all six levels registered; restrict the slash menu and Turn-into to three; style h4–h6 as h3.
- **`MenuButtonAddImage`** and its `window.prompt("Image URL")`. It drives the phantom editor and does nothing; all 102 media rows carry the paste signature.
- **Blockquote as an affordance.** 0 of 814 notes. Leave the StarterKit node registered so a pasted blockquote isn't flattened; never surface it. Don't port mui-tiptap's blockquote rail.
- **Underline and strikethrough.** 0 notes each. Italic is borderline (17 notes) — keep `Mod+I`, give it no button.
- **The `<task>` node as an insertion path.** Zero created in all of 2026. Keep parse/render for the 192 legacy nodes; stop offering it.
- **The `qq` input rule** — deleted outright, not anchored. **And the `/prompt ` input rule** once the slash menu ships.
- **The `@` menu's stage-1 query filter** (`ActionMenuList.tsx:57-58`). Note search moves to `[[`; `@` becomes a fixed action palette that can't filter itself empty.
- **The fixed 21-control MenuBar as a concept.** 7 of 21 dead or broken, MUI chrome in a Mantine app, all 21 rebuilt on every transaction.
- **`tiptap@^1.32.2`** (`package.json:90`) — the v1 package, zero imports. `npm rm tiptap`. Same pass: `@tiptap/extension-highlight` is installed with zero imports — register it or drop it.
- **The `!important` declarations** at `styles.scss:26, 73, 77, 81, 85, 89` and the dead rules beside them, once `disableDefaultStyles` lands.
- **The `.MuiOutlinedInput-notchedOutline` dark-mode override** at `Editor.tsx:310-312`. mui-tiptap renders `MuiTiptap-FieldContainer-notchedOutline`; there is no MUI OutlinedInput in the tree. This rule has never matched an element.
- **Dropdown and DataTable as promoted affordances.** 2 and 6 notes, with 11 of 27 dropdown instances and 3 of 9 data tables already soft-deleted, and a live cross-note data-loss path. Slash-menu entries at the **bottom**, behind aliases.
- **Further investment in public sharing and pinning.** Share is fully built — token mint/regenerate/revoke, PublicLayout route, server-side renderer — and used on **0 of 814 notes in 24 months**; the renderer can't show DataTable content or Prompt bodies anyway, so a shared long note would be missing up to 95% of its text. Pinning: 2 notes. Keep the endpoints, demote Share below the fold, spend nothing more. Same verdict on PDF export.
- **`MIN_SEARCH_LENGTH = 2` and `SEARCH_TIMEOUT = 300`** in `NoteLinkList.tsx:14-15`. Against a local Typesense that's latency you read as "nothing happened" — a plausible contributor to 1-in-814. Use 1 and 120ms.

---

## 6. What was considered and rejected

| Rejected | Why |
|---|---|
| **Focus mode / typewriter scrolling** | All three designers rejected independently. Median 849 chars, 571 list-dominant, 28% sub-400-char captures. Take only `scrollThreshold`/`scrollMargin`. |
| **URL bookmark / embed cards** | 308 anchors, mostly auth-gated internal hosts that hand a scraper a login page. Adds SSRF surface + cache table + scraper endpoint for near-zero payoff. |
| **AI auto-tagging** | Demand is real (only 285/814 notes carry a tag) but the vocabulary is being actively corrupted by a live bug that fired 2026-07-29. Pouring a suggester over a garbage taxonomy sets it in concrete. Fix §2.9, add rename/merge, let it stabilize — *then* it's a 30-line prompt. |
| **`@tiptap/extension-typography`** | 1,416 em-dashes and 122 curly apostrophes already present from the OS. The emDash rule would turn `--force` into an em-dash for someone who writes CLI flags across 153 notes. |
| **AI in the editor (selection bubble, streaming, structure repair)** | The most interesting research in the pack and still the wrong thing to build *now*. Three hard prerequisites: the API is deliberately poll-based (BullMQ + `GET /conversations/:id/messages/poll`) with no streaming anywhere; streaming into the doc collides head-on with a 500ms full-document PUT (a 30-second generation fires ~60 PUTs of up to 75KB — the exact mechanism behind version 501); and accept/reject is non-negotiable against a save path with no history. Retrieval would also miss your densest notes because `search.service` deletes 12.2% of the corpus. **The natural first ship once `note_versions` exists is attaching a model to the existing Prompt node — 317 instances, 23 stuck on `status='running'` — not a new bubble menu.** |
| **Migrating away the 2,532 empty paragraphs** | Batch-rewriting 583 notes through a save path that provably destroys undeclared attributes, against a schema with no version history, is the single worst risk available. The CSS fix makes existing notes read correctly and removes the incentive to create new ones. If ever wanted: opt-in per-note `/tidy` with a preview, after `note_versions`. |
| **Auto-converting the 423 bold-only paragraphs** | Same reasoning — 98 notes of unrequested mutation. Include them in the outline as synthetic entries and offer a per-paragraph hover chip. Decoration and opt-in, never bulk rewrite. |
| **Hover drag handle** | Median 11 blocks; the menu is the value and Alt+↑/↓ + `/` deliver it far cheaper. Also a live bug would make a gutter handle worse: `handleEditorAreaClick` fires `focus('end')` for any click outside `.ProseMirror`, **including the gutter a handle would live in** — narrow that to `event.clientY > proseMirrorRect.bottom` regardless. |
| **TipTap v3 migration / dropping mui-tiptap** | Both real, both separate projects. v3 changes `useEditor` semantics and `getPos()` can return undefined across five custom NodeViews — don't debug that concurrently with everything above. Dropping mui-tiptap is smaller than it looks (three symbols across six files) but you must **replace** `TableImproved`, `ResizableImage`+`insertImages`, `LinkBubbleMenu` and `TableBubbleMenu`, and tables are load-bearing. This plan instead takes the one prop that actually matters (`disableDefaultStyles`) without touching the dependency. *(A 2.5.7 → 2.27.2 bump is close to free and worth doing on its own.)* |
| **Mobile toolbar redesign / split view** | Weekday- and desktop-dominant; all 102 media are pasted screenshots. Retiring the toolbar already fixes the worst mobile symptom for free. **The one mobile item worth doing is a two-line bug fix:** `AppLayout` renders a hard-coded 400px pinned `<ChatDrawer renderAsSidebar>` with **no `isMobile` guard**, leaving the note ~0 width on a 390px viewport — wrap it in the `isMobile` check already computed in that file. Also raise editor mobile padding from 5px to 16px once measure is capped. |
| **Real-time collaboration; optimistic concurrency** | Collaboration: one user, zero shares in 24 months. Not close. Optimistic concurrency is a genuine gap (your own tab strip makes two tabs on one note normal, and they silently destroy each other) but `expectedVersion` changes a DTO shape shared by the pin/move/title paths, and a bad 409-merge UI can lose the *current* buffer — worse than last-write-wins. `note_versions` + the shadow buffer cover the realistic single-user losses at far lower risk. |
| **In-note recording, dictation, emoji picker, Mathematics, more DataTable** | Voice: 19 transcriptions, all task commands, none ever produced note content — the gap is real but worthless without a keyboard layer; wait until ⌘K proves you adopt hotkeys. Emoji: you type them directly (🟢×31, ✅×16). Mathematics: zero LaTeX in 814 notes. DataTable: 6 live tables against 83 prose tables in 67 notes — **the fork went the wrong way**; fix its data-loss path and make the plain table's Tab/Shift-Tab cell nav discoverable instead of adding features. |

---

## 7. Corrections the review caught

The two adversarial reviewers found six substantive errors in the synthesized plan. All verified against source before inclusion above.

| Claim | Reality |
|---|---|
| "Pass `editorDependencies={[noteId, openNote]}` so `editorProps` stops being frozen" | **Backwards.** A non-empty deps array is exactly what makes `setOptions` unreachable — it destroys and rebuilds the editor, adding a third full parse on mount. Verified at `@tiptap/react/dist/index.js:739-752`. |
| "Restore the Prompt `collapsed` attribute — 54 notes are one keystroke from losing it" | **Not a bug.** Commit `faee06b` (2026-06-07) *deliberately* removed it: *"Remove the expanded view state and chevron toggle… Drops the `collapsed` node attribute — existing notes parse fine."* The read view is now unconditionally title-only, so the attribute has no UI to drive. The 211-true/6-false split is pre-June-7 bytes, not user state. The general lesson stands: an attribute a node doesn't declare is silently dropped on the next save. |
| "Pass `shouldRerenderOnTransaction={false}`" | **Breaks the table and link bubble menus.** They compute visibility inline during React render with no transaction subscription of their own. Verified at `mui-tiptap/dist/esm/TableBubbleMenu.js:97`. |
| "`CollapsibleHeading.configure({ levels: [1,2,3] })`, style h4–h6 as h3" | **Silently demotes `<h4>` to `<p>`.** `parseHTML()` is derived from `options.levels`, so the CSS would never match anything. Restrict the offer surface, not the schema. |
| "`setQueryData(['note', id], data)` in `onSuccess`" | **Strips tags from the cache.** PATCH and GET return different shapes (`update` skips `addTagsToNotes`). Tags visibly disappear on first autosave. Merge, or hydrate on the server. |
| "Slash-menu items schema-gated exactly as `AtMenuList.tsx:61-63`" | **Copies a bug onto the primary insertion surface.** The schema check passes in the noteId-less task-description editor. Gate on `editor.storage.*.noteId` instead. |

Two smaller factual slips: `markdown-it` is **14.1.0** and transitive, not 15.0.0; and `Shift-Tab` **is** bound on `TaskItem` today (only `Tab` is nested-gated) — the fix is unchanged.

---

## 8. Sequencing

```
TIER 1   ① nested checklists (xs)
         ② search extraction + deletedAt filters + preview backfill   ← fixes the index
         ③ stylesheet commit A: disableDefaultStyles + faithful port
         ④ placeholder + autofocus + delete-empty-on-unmount          ← depends on ③
         ⑤ stylesheet commit B: rhythm, measure, typography, dark mode
         ⑥ getHTML() one-liner, then the dirty-ref rewrite
         ⑦ save path: flush, maxWait, partials, status, shadow buffer
            + AI-chat reconcile (must ship together — see §2.16)
         ⑧ note_versions                                              ← pulled up
         ⑨ collapse restore + guards                                  ← needs ⑧
         ⑩ paste: markdown + Mod-Shift-V + multi-file images
         ⑪ block keymap + cheat sheet (same release)
         ⑫ TagManager double-commit + rename/merge on /tags
   │
TIER 2   ① router catch-all + errorElement                            ← before daily notes
         ② slash menu + shared suggestion fixes                        ← before ④
         ③ [[ note search + create-on-miss                             ← before backlinks
         ④ toolbar retirement → bubble                                 ← after ②
         ⑤ ⌘K palette                                                  ← after Tier1 ②
         ⑥ daily notes
   │
TIER 3   find-in-note · outline · one task model · backlinks · visual language
```

**Three orderings the reviewers were emphatic about, and are right about:**
- The slash menu comes **before** toolbar retirement. Retiring 21 buttons removes the only affordance a 100%-mouse-driven user has; consider keeping a single overflow button for one release.
- `[[` comes **before** backlinks, or the panel renders empty on 813 notes and reads as broken.
- The search-extraction fix comes **before** anything retrieval-shaped. Your own rule: nothing should be built on a garbage index.

---

## Appendix — measurement commands

```bash
PW=$(grep DATABASE_URL .env | sed -E 's|.*://[^:]+:([^@]*)@.*|\1|')
docker exec -e PGPASSWORD=$PW notes-db-1 psql -U griffin -d notes -t -A -F'|' -c "<query>"
```

Full agent transcripts: `~/.claude/projects/-home-griffin-projects-notes/*/subagents/workflows/wf_a6754ea1-8aa/`
