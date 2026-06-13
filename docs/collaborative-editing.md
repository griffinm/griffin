# Real-Time Collaborative Editing — Design & Implementation Plan

> Status: Proposal · Owner: Lead Engineer · Last updated: 2026-06-13

---

## 1. Summary / Goals & Non-Goals

### What we are building

Today a note can only ever be edited by its single owner, and even that owner editing in two browser tabs silently loses data. This document proposes the architecture and a phased plan to make it safe — and eventually pleasant — for **more than one person (or more than one tab/device of the same person) to edit the same note at the same time**.

Concretely, "more than one person editing a note at once" means:

- **Concurrent prose editing** of the note body with automatic, conflict-free merge — no lost keystrokes, no last-write-wins clobbering.
- **Live presence**: seeing who else has the note open and where their cursor/selection is.
- **A sharing model** so a note can be reachable by more than one user, with **viewer / editor** roles.

### Goals

1. **Eliminate silent data loss.** The single most important, demonstrable defect today is last-write-wins on the whole HTML blob. This must close even before true co-typing ships.
2. **True concurrent editing of the prose body** via a CRDT, so collaborators can type together.
3. **A sharing/permissions model** (a hard prerequisite — see below) with live presence/cursors.
4. **Keep everything downstream working**: Typesense search, note previews, the integer `version` display, and the four `associate*` reconcilers that prune embedded-entity rows.
5. **Zero-downtime, reversible migration** of existing HTML notes.
6. **Pragmatic for a personal-notes app.** Ship a conflict-safety floor early; treat full co-typing as a flag-gated end state, not a big-bang rewrite.

### Non-Goals (v1)

- **True CRDT merge of embedded-entity *contents***. Data tables, tasks, dropdown selections, and rich-text data-table cells live in their own Prisma rows *outside* the document. v1 keeps them single-writer with an optimistic-concurrency guard; real per-cell merge is deferred (§7).
- **Multi-node horizontal scale.** The app runs one `api` container today. We stay single-instance through the CRDT rollout and only wire Redis pub/sub + sticky sessions when a second replica is actually run.
- **Real-time merge of the nested `RichTextCell` editor** — deferred to a per-table Y.Doc (§7).
- **Email-invite onboarding of non-existent users** — v1 shares only to existing accounts.

### Prerequisite call-out: there is no sharing model today

**Collaborative editing presupposes that more than one user can reach a note, and that capability does not exist.** The app is a strict single-owner chain: `Note → Notebook → User`, enforced by an inline Prisma where-clause `where: { id, notebook: { user: { id: userId } } }` duplicated across the notes, data-tables, dropdowns, tasks, and questions services. There is no collaborator/ACL/share table anywhere. **A sharing model is therefore Phase 0 of this plan and a blocking prerequisite for every later phase** — without it, "two people editing one note" is unreachable regardless of how good the merge engine is.

---

## 2. Current State

A concise, grounded picture of what exists (all verified against the codebase):

- **Content is one HTML string.** `Note.content String?` (`apps/api/prisma/schema.prisma:109`) is the single source of truth for the editable body. Every save path is `editor.getHTML()` → `PATCH /notes/:id { title, content }`. There is **no `getJSON()`** in the note editor; the canonical serialization is HTML.
- **REST PATCH save, last-write-wins.** `NoteService.update` (`apps/api/src/notes/notes.service.ts:133-185`) does an ownership-scoped `findFirst`, then an unconditional `prisma.note.update({ where: { id } })`. Two writers silently clobber each other.
- **Integer `version`, informational only.** `version Int @default(1)` (`schema.prisma:112`) increments by 1 *only when* `data.content !== existingNote.content` (`notes.service.ts:165-173`). The client never sends it back (it is not in `UpdateDto`); there is no `If-Match`, no `expectedVersion`, no 409. **It is a bare change counter, not a history pointer** — no prior content is stored, and "Version N" in the note menu is not restorable.
- **A history extension is active locally.** Undo/redo comes from `StarterKit` (which bundles `@tiptap/extension-history` and enables it unless `history:false` is passed). `Editor.tsx` only passes `heading:false`, so local History is **on** and wired to the `MenuButtonUndo`/`MenuButtonRedo` toolbar buttons.
- **One user per note.** Authorization is the single inline where-clause above, duplicated per resource. No websockets, no `ws` server, no `yjs`/`@hocuspocus/*`/`@tiptap/extension-collaboration` anywhere.
- **Associate-style side effects on every save.** After the content write, five fire-and-forget (un-awaited) effects run (`notes.service.ts:178-182`): `searchService.addNote` (Typesense) plus `associateTasks`, `associateQuestions`, `associateDropdownInstances`, `associateDataTables`. Each pruner **regex-scrapes ids out of the saved HTML** and soft-deletes any row of its type whose id is absent. Only `associateDataTables` has a 60s `createdAt` grace window; the other three have none. (`searchService.addNote` also calls `note.content.replace(...)` with no null guard — it throws on null content.)
- **Embedded NodeView entities live outside the document.** Of the 8 custom plugins, three are fully self-contained in the HTML (**Prompt, NoteLink, CollapsibleHeading**) and safe. Five are **backend-backed by an opaque id** in the HTML (`taskid`/`questionid`/`instanceid`/`tableid`) with real data in their own Prisma tables: **Task, Question (hybrid), Dropdown, DataTable**, plus the nested **RichTextCell** editor whose HTML lives inside a DataTable row's JSON. DataTable edits never touch the document — they PATCH `/data-tables/:id` on a 450ms debounce with no version guard. Backing rows are created **lazily on NodeView mount** (insert with empty id → POST → `updateAttributes(id)`), and copy/paste de-dup relies on a local `appendTransaction` that assumes both copies live in one client's document (Task has no dedup at all).
- **Infra.** Single `api` container; nginx already sets `Upgrade`/`Connection: upgrade` on `/api/`; `redis:7-alpine` already runs (used by BullMQ). Ports are inconsistent (3100 vs 3000 vs 8080). Auth is a 60-day HS256 JWT in an httpOnly, `sameSite=lax` cookie named `jwt` — JS cannot read it, so the browser auto-attaches it on same-origin requests.

The implication that shapes the whole design: **the editor change (Yjs) is the smaller part of the work.** The bulk is sharing/authz, WS auth, a server-side HTML-derivation seam to keep search/preview/pruners alive, and fixing the embedded-entity single-writer races.

---

## 3. Recommended Architecture

**Adopt Yjs (CRDT) + TipTap Collaboration + an embedded Hocuspocus sync server**, with the per-note Y.Doc as the authoritative store of the editable body and the existing `Note.content` HTML kept as a **server-derived read-model**.

Firm recommendations (justified throughout, summarized here):

- **CRDT over OT over locking** for the prose body (full comparison in §12). Yjs is mature, TipTap-native, gives offline-merge and free awareness, and avoids hand-writing a transform server.
- **Hocuspocus over a custom Nest gateway or plain `y-websocket`** (§5). It provides `onAuthenticate`/`onLoadDocument`/`onStoreDocument` hooks that map exactly onto our auth and side-effect needs.
- **Embedded, same-origin, single-instance.** Run Hocuspocus inside the existing Nest process, attached to the same HTTP server, proxied at `/api/collab` so the httpOnly cookie is sent on the WS upgrade.
- **Y.Doc → HTML is one-way.** The server always derives HTML from the authoritative doc; HTML is never read back into the doc except during the one-time migration seed.
- **Embedded entities stay out of the CRDT** as id-referencing atoms; their races are hardened, not merged (§7).

### Data-flow diagram

```
   ┌──────────────── Browser (ui2) ───────────────┐
   │  TipTap editor (Editor.tsx)                   │
   │   StarterKit (history:false) + Collaboration  │
   │   + CollaborationCursor  ── binds to ──┐      │
   │                                        ▼      │
   │                                   ┌─────────┐ │
   │   backend-backed NodeViews ──┐    │ Y.Doc   │ │
   │   (Task/Dropdown/DataTable)  │    │ (local) │ │
   │     id refs in doc; data via │    └────┬────┘ │
   │     REST + React Query       │         │      │
   └──────────────┬───────────────┘    HocuspocusProvider
                  │ REST (/api/...)         │ WS (binary y-protocol + awareness)
                  │ data-table/task/etc.    │
   ════ nginx (same origin) ════════════════╪══════════════════
                  │ /api/                    │ /api/collab/  (Upgrade; jwt cookie sent)
                  ▼                          ▼
   ┌──────────────────────── NestJS API (single process) ────────────────────────┐
   │  REST controllers ──► AccessService ──► NoteService / DataTablesService ...   │
   │                                                                              │
   │  Embedded Hocuspocus server (CollaborationModule)                            │
   │    onAuthenticate: parse jwt cookie → validateJwt → resolveNoteRole          │
   │                    (reject if null; readOnly for VIEWER)                     │
   │    onLoadDocument: load NoteYjsDoc.state  ── or seed once from Note.content   │
   │    onStoreDocument (debounced ~2s):                                          │
   │        1. persist NoteYjsDoc.state (Bytes)                                   │
   │        2. derive HTML from Y.Doc via shared libs/editor-schema               │
   │        3. write Note.content + preview + version bump                        │
   │        4. searchService.addNote + the four associate* pruners                │
   │        5. throttled NoteSnapshot capture (version history)                   │
   └───────────────┬───────────────────────────────────────────────┬─────────────┘
                   ▼                                                 ▼
        ┌────────────────────┐                          ┌────────────────────────┐
        │ Postgres (Prisma)  │                          │ Typesense (search)     │
        │  notes (HTML view) │                          └────────────────────────┘
        │  note_yjs_docs ◄── authoritative Y.Doc binary                            
        │  note_snapshots    │   Redis (awareness/pub-sub) — only when multi-node  
        │  note_collaborators│                                                     
        └────────────────────┘                                                     
```

The single most important design point: **by materializing HTML server-side from the authoritative Y.Doc on each persist, every downstream consumer (Typesense, preview, the four pruners, the `version` display) keeps working with zero rewrite of its internals.**

---

## 4. Data Model & Persistence Changes

### 4.1 Y.Doc storage — a sibling table, not a column on `notes`

Store the Y.Doc binary in Postgres (durable), **not** Redis (which is for pub/sub only). Put it in a sibling table so the binary never rides along on the many `note.findFirst`/`findMany` reads — the codebase already excludes `content` from `noteListSelect` for the same reason, and this instinct applies double to a binary blob.

```prisma
model NoteYjsDoc {
  noteId      String   @id @map("note_id")
  state       Bytes    @map("state")         // Y.encodeStateAsUpdate(doc) — full snapshot
  stateVector Bytes?   @map("state_vector")  // Y.encodeStateVector — for diff sync
  clock       Int      @default(0) @map("clock")
  updatedAt   DateTime @updatedAt @map("updated_at")
  note        Note     @relation(fields: [noteId], references: [id], onDelete: Cascade)
  @@map("note_yjs_docs")
}
```

**Single-snapshot model, not an append log.** Each debounced `onStoreDocument` writes the merged `Y.encodeStateAsUpdate(ydoc)` as one replaced row (Hocuspocus's `Database` extension default). Hocuspocus keeps the in-memory doc authoritative between persists and only needs the latest merged state to rehydrate. An append-only update log buys fine-grained crash recovery the current 500ms-debounce last-write-wins model does not provide anyway — so it is explicitly out of scope.

### 4.2 Keeping `Note.content` / preview / search consistent (the dual-source-of-truth problem)

The Y.Doc becomes the source of truth for the **body text/structure**; `Note.content` becomes a **derived read-model regenerated on each persist**:

- In `onStoreDocument`, render Y.Doc → ProseMirror node → HTML server-side, write it into `Note.content`, rebuild `preview` via the existing `buildNotePreview`, bump `version`, and then fire the existing `searchService.addNote` + four `associate*` calls **unchanged**.
- **Direction of truth is one-way: Y.Doc → HTML.** The HTML column is never read back into the doc except during the one-time migration seed (§9).

**The load-bearing dependency: a shared ProseMirror schema.** Extract the extension list from `Editor.tsx:60-125` into a new Nx lib (`libs/editor-schema`) importable by both `apps/ui2` and `apps/api`, so the server renders byte-identical node/attribute output. The custom nodes' server-side `toDOM`/`parseDOM` **must emit the same attribute names the regex pruners expect** (`taskid`, `questionid`, `instanceid`, `tableid`). Any divergence corrupts rendering and the pruners mass-soft-delete live rows — this is the highest-severity correctness risk (§11) and is why the schema must be a single shared definition.

### 4.3 `version` and real version history

Two concepts the codebase currently conflates into one integer:

- **Keep `version Int`**, redefined to bump **once per `onStoreDocument` persist** (a server snapshot count) instead of per HTML-diff. The note menu display keeps working; the field stays read-only end-to-end. **Body edits (collab) bump it; title edits (REST) must not** — enforce body-only bumping to avoid double-counting.
- **Build real history on Yjs snapshots** (the native CRDT mechanism), captured on a throttle inside the persist hook:

```prisma
model NoteSnapshot {
  id        String   @id @default(uuid())
  noteId    String   @map("note_id")
  snapshot  Bytes    @map("snapshot")  // Y.snapshot(doc) encoded
  html      String?  @map("html")      // rendered HTML at capture, for cheap preview/restore
  label     String?  @map("label")     // "autosave" | "manual"
  version   Int      @map("version")
  createdAt DateTime @default(now()) @map("created_at")
  note      Note     @relation(fields: [noteId], references: [id], onDelete: Cascade)
  @@index([noteId, createdAt])
  @@map("note_snapshots")
}
```

Restore = compute the doc at the snapshot and apply it as a **new Yjs update** (CRDT-safe; never a hard overwrite). Reconstructing history from the lossy regenerated HTML would lose structure and embedded-entity ids, so snapshots are the correct substrate.

### 4.4 `Note` model additions

```prisma
model Note {
  // ... existing fields ...
  version       Int           @default(1) @map("version")   // now: persist count, body-only
  yjsMigratedAt DateTime?     @map("yjs_migrated_at")
  noteYjsDoc    NoteYjsDoc?
  snapshots     NoteSnapshot[]
  collaborators NoteCollaborator[]                          // §8
  // ...
}
```

### 4.5 Optimistic concurrency for embedded entities

Add a `version`/`updatedAt` guard to `DataTable` (and `Task`) so a stale concurrent writer is **rejected** rather than silently clobbering. This converts today's silent data loss on `/data-tables/:id` PATCHes (whole `rows`/`columns` arrays, no etag) into a recoverable 409.

### 4.6 Migration of existing HTML notes

See §9 — lazy, per-note, idempotent, reversible, gated by `yjsMigratedAt`.

---

## 5. Backend / Sync Server

### 5.1 Decision: Hocuspocus, embedded, over a Nest gateway or plain `y-websocket`

**Why Hocuspocus over a custom `@WebSocketGateway`.** A custom gateway means hand-implementing the y-protocol sync (state-vector exchange), awareness encoding, doc GC, debounced persistence, and binary framing. There is zero `@nestjs/websockets`/socket.io investment to protect today, and socket.io's framing fights the raw-binary y-websocket protocol. Hocuspocus provides `onAuthenticate`/`onLoadDocument`/`onStoreDocument` out of the box.

**Why Hocuspocus over plain `y-websocket`.** The reference `y-websocket` server has no first-class auth hook and no structured persistence callbacks. Hocuspocus's hooks map directly onto our two needs: cookie auth and the side-effect re-wiring.

**Why embedded (in the Nest process) over standalone.** (1) Auth is a cookie — `jwt` is `httpOnly; sameSite=lax`, so a **same-origin** WS upgrade is the only way the browser auto-sends it. (2) The hooks need `PrismaService`/`AuthService`/`AccessService` via DI — embedding gives direct access instead of a second service with duplicated DB/JWT config. (3) Deployment is a single container behind nginx that already sets the upgrade headers on `/api/`; adding a `location /api/collab` to the same container is trivial.

Wire it as a `CollaborationModule` whose provider constructs the Hocuspocus `Server` in `onModuleInit`; in `main.ts`, after `app.listen`, attach its `ws.Server` to the existing `http.Server` via an `'upgrade'` listener gated on `req.url.startsWith('/api/collab')`. This avoids `app.useWebSocketAdapter` (socket.io-oriented) entirely.

### 5.2 WS authentication via the httpOnly JWT cookie

`onAuthenticate({ requestHeaders, documentName })`:

1. Parse the `cookie` header from the upgrade request, extract `jwt`, call the existing `AuthService.validateJwt` (HS256 + `JWT_TOKEN_SECRET`, loads the User). **Add an explicit null guard** — `validateJwt` returns `undefined` for a deleted user today and the connection context will dereference `.id`.
2. `documentName` is the noteId (room = note). Resolve access via `AccessService.resolveNoteRole(noteId, userId)` (§8). Reject if `null`; set `connection.readOnly = true` for `VIEWER`/`COMMENTER` (Hocuspocus's native read-only mode accepts awareness but rejects doc updates server-side — true read-only without trusting the client).
3. Return `{ user: { id, name, color }, role, epoch }` as connection context for later hooks.

Because the 60-day JWT is non-revocable at the token layer, authorization is enforced **per connection at this hook** (re-checked on every new socket), never trusted from the token. Keep collab same-origin behind nginx; add **production CORS and strict WS `Origin` validation** (current CORS is dev-only, pinned to `localhost:4200`) to defend against cross-site WebSocket hijacking.

### 5.3 Persistence + re-running the side effects

`onLoadDocument`: load `NoteYjsDoc.state` if present; otherwise seed once from `Note.content` (§9).

`onStoreDocument` (Hocuspocus-debounced, ~2s idle), in order:

1. Persist `NoteYjsDoc.state` (and `stateVector`, bump `clock`).
2. **Materialize HTML** from the Y.Doc via `yDocToProsemirrorJSON` (y-prosemirror) + the shared `libs/editor-schema` → `DOMSerializer`. Always emit at least `''`.
3. `prisma.note.update` with HTML + `preview` + body-only `version` bump.
4. Re-run `searchService.addNote` and the four `associate*` reconcilers against the materialized HTML — **this is the new trigger point replacing the REST PATCH path for body content.**
5. Throttled `NoteSnapshot` capture.

**Pruner hardening (ship together with §7's client-minted ids, not after):**

- Because the server now always materializes the **full** current doc HTML from a single authoritative doc, the "competing stale client HTML blobs mass-delete rows" hazard is largely eliminated.
- Still, **extend the 60s `createdAt` grace window (currently DataTable-only) to all four pruners** — or, better, switch to **delta-based pruning** (only prune ids that were present in a *previous* snapshot and have since disappeared, guarded by a per-doc revision so an older save can't prune newer rows). This prevents a collaborator's just-added, client-minted node from being soft-deleted before its id reaches the materialized snapshot.
- **Add the missing null-content guard** before `searchService.addNote`'s `note.content.replace(...)` (a migrated note can transiently have empty content on this path).

### 5.4 REST path for migrated notes

Once `yjsMigratedAt` is set, `NoteService.update` must **reject body-`content` writes** (accept only `title`/`notebookId`/`pinnedAt`); the content-version bump and the five side effects move to `onStoreDocument`. Un-migrated notes keep the full old REST behavior, so rollout is incremental.

---

## 6. Frontend / Editor Changes

All changes in `apps/ui2/src/components/Editor/Editor.tsx` and `apps/ui2/src/views/note/NoteView.tsx`. New root deps: `yjs`, `y-prosemirror`, `@tiptap/extension-collaboration`, `@tiptap/extension-collaboration-cursor`, `@hocuspocus/provider`.

1. **Drop local History.** `StarterKit.configure({ heading: false })` → `StarterKit.configure({ heading: false, history: false })`. Collaboration brings its own Yjs undo manager; leaving History on triggers TipTap's duplicate-plugin conflict.
2. **Add Collaboration + CollaborationCursor.** `Collaboration.configure({ document: ydoc, field: 'default' })` and `CollaborationCursor.configure({ provider, user })`.
3. **Stop seeding `content`.** Remove `content: value || ''` from `useEditor` (`Editor.tsx:129`) and the `content={value}` prop on `<RichTextEditor>` (`Editor.tsx:291`). Collaboration forbids seeding (it would duplicate content into the shared doc on every client). Content comes from the server-authoritative `onLoadDocument`.
4. **Fix the dual-source-of-truth.** `Editor.tsx` currently passes both `extensions`/`content` to `useEditor` **and** to `<RichTextEditor>` even though it provides the editor via `RichTextEditorProvider`. Drop those props on `<RichTextEditor>` so the provided editor is the only source — otherwise mui-tiptap may instantiate a second, non-collaborative editor.
5. **Provider lifecycle replaces remount-as-content-sync.** Remove `key={noteId}` from `<Editor>` in `NoteView.tsx`. Create one `HocuspocusProvider({ url: '/api/collab', name: noteId, document: new Y.Doc() })` per noteId in a `useEffect`/`useMemo`, and **destroy it on cleanup** (`provider.destroy(); ydoc.destroy()`). Missing cleanup leaks WS connections and Y.Doc instances on every note switch.
6. **Save flow.** Remove the 500ms `debouncedUpdate → getHTML() → PATCH content` autosave for the body (`NoteView.tsx:42-59`); the body now persists via `onStoreDocument`. **Title stays on REST** (single source of truth in the row; accepted last-write-wins on title text).
7. **Undo/redo.** `MenuButtonUndo`/`MenuButtonRedo` keep working but now route through Collaboration's y-undo manager (`editor.commands.undo()`/`redo()`). Verify `editor.can().undo()` reflects the Yjs undo stack.
8. **Presence.** Render the "who's here" list and live cursors from `provider.awareness.getStates()`. **Seed identity server-side** (from `onAuthenticate` context) so a client cannot spoof its name; color is derived deterministically from `userId`. Viewers (read-only sockets) still publish awareness and appear in the list.
9. **Keep the `editor.storage.dropdown.noteId` / `dataTable.noteId` side-channel** (`Editor.tsx:135-142`) — independent of content, still needed by NodeViews.
10. **Read-only UI for viewers.** When the resolved role is `VIEWER`, disable editing affordances (server-side `connection.readOnly` is the real enforcement; the UI gate is cosmetic).

---

## 7. Custom Plugin / Embedded-Entity Handling

The Y.Doc carries the note's ProseMirror structure + **opaque ids only**. Anything stored outside the doc gets zero CRDT conflict resolution. The systemic fix for the backend-backed nodes is two-fold: **(a) mint every backing-row id client-side at node insertion** (eliminating the empty-id lazy-create window that two clients can race on), and **(b) make every dedup `appendTransaction` deterministic/idempotent** (a stable winner across clients), adding one to Task which has none.

| Plugin | Hazard under concurrent editing | Handling (v1 unless noted) |
|---|---|---|
| **Prompt** | None — `title`/`status`/`content` are node attrs, merge as doc state. | None beyond schema parity. Safe. |
| **NoteLink** | None — `data-id`/`data-label` span, pure reference. | None. Safe. |
| **CollapsibleHeading** | The `collapsed` boolean now syncs between users (doc state); the per-client `DecorationSet` already resets per client. | Keep `collapsed` synced; do **not** sync the DecorationSet (local view state). UX decision, not an integrity issue. |
| **Task** | **Highest risk.** No dedup plugin at all → copy/paste shares one Task row (editing/deleting one affects both). Lazy `createTask`-on-first-edit + `fetchedRef` race when two clients edit the same new task. | Add an `appendTransaction` dedup mirroring Dropdown's; **mint `taskId` client-side at insertion** so concurrent mounts converge on one row. Task *fields* remain last-write-wins (single-author-at-a-time in practice). |
| **Dropdown** | Has dedup, but it only works when both copies live in one local doc. Under CRDT merge of a remote paste, each client's `appendTransaction` runs independently → both reset (orphan) or neither (shared). | **Mint `instanceId` client-side at insertion** (no empty-id mount race). Make dedup commutative: pick the surviving duplicate by a **stable tiebreak (minted-id ordering / creation timestamp)**, not document position. Selection PATCH stays last-write-wins (single-select pill). |
| **DataTable** | Table edits never touch the doc; PATCH whole `rows`/`columns` on a 450ms debounce with **no etag** → two users silently clobber. Clone-on-paste (`cloneFrom`) can double-clone under merge. | Treat the node as an atomic id-holder. **Tier 1 (ship):** add `version`/`updatedAt` to the row, send with PATCH, 409 + refetch on stale — converts silent loss to recoverable conflict. **Tier 2 (deferred):** give each table its own per-`tableId` Y.Doc (second Hocuspocus room) for real cell/row merge. Route paste-clones through the existing server-side `POST /data-tables/clone` exactly once (guard with client-minted id). |
| **RichTextCell** (nested editor in DataTable JSON) | Wholly unmergeable — whole-cell-HTML clobber. | v1: document as last-write-wins; the one-editor-at-a-time mount reduces (not eliminates) collisions. **Tier 2:** store each cell as a `Y.XmlFragment` in the table's Y.Doc and bind via y-prosemirror. |
| **Question** | Hybrid: `questionId` references a row **and** `questionContent`/`questionAnswer` duplicate data in attrs → the attr copies merge in the doc but can diverge from the DB row. | **Pick one source of truth.** Recommend collapsing to **self-contained** (like Prompt) if questions aren't queried outside the note; otherwise to a pure id-holder (like Task). |

**Pruning safety:** with server-minted (client-generated, embedded-at-insertion) ids, the "autosave with `tableid=''` before id write-back" race disappears, so the grace windows become belt-and-suspenders. The pruners run only against the Hocuspocus-derived canonical HTML, guarded by a per-doc revision (§5.3).

**Global Dropdown definitions** (shared across notes via `Dropdown → DropdownOption`) remain a cross-note cascade: renaming/deleting an option propagates everywhere it is referenced. This is a product decision (isolate per shared note vs keep global) flagged in §13; no v1 change.

---

## 8. Sharing, Permissions & Presence

### 8.1 Sharing model

**Minimal (ship first): note-grained `NoteCollaborator`.** The owner is *not* a row — ownership stays implicit via `note.notebook.userId` (treated as an implicit `OWNER` > `EDITOR`), so existing owner queries stay valid and no backfill is needed.

```prisma
enum ShareRole { VIEWER COMMENTER EDITOR }

model NoteCollaborator {
  id        String    @id @default(uuid())
  noteId    String    @map("note_id")
  userId    String    @map("user_id")
  role      ShareRole @default(VIEWER)
  invitedBy String    @map("invited_by")
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  note      Note @relation(fields: [noteId], references: [id], onDelete: Cascade)
  user      User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@unique([noteId, userId])
  @@index([userId])
  @@map("note_collaborators")
}
```

**Complete (later): `NotebookShare`** grants an inherited role to every note in a notebook (and its `parentId` descendants — `notebook.service.ts` already walks ancestors). Resolution precedence for a note: implicit owner > `NoteCollaborator` > `NotebookShare` on the note's notebook > `NotebookShare` on any ancestor; **highest role wins**.

**Recommendation:** ship `NoteCollaborator` (note grain) in v1 — notes are what users open, and it has the smallest revocation surface. Notebook sharing is a fast-follow.

### 8.2 The single authorization chokepoint

Authorization is duplicated across ~6 services today, so adding sharing by editing only `notes.service.ts` would leak or block access inconsistently. Introduce one `AccessService`:

```ts
resolveNoteRole(noteId, userId): Promise<ShareRole | 'OWNER' | null>
assertNoteRole(noteId, userId, min: ShareRole): Promise<void>  // throws ForbiddenException
```

Route **every** inline `notebook: { user/userId }` where-clause through it — in `notes`, `data-tables` (`assertOwnedNote`), `dropdowns`, `tasks`, `questions`, and `media`. This is essential: those resources hold the real data for backend-backed editor nodes, so sharing a note without sharing them renders the note unusable for an editor. Use an **audit grep** for the old where-clause to guarantee no site is missed. `findAllForUser` widens to UNION owned notes with collaborator-derived ids, and `noteListSelect` exposes the resolved role for UI badges.

Share endpoints (owner-only, under `AuthGuard`): `POST/GET/PATCH/DELETE /notes/:id/shares`, invite-by-email to an **existing** user (404 on unknown email — the only user-creation path is sign-up).

### 8.3 WS authorization, presence, read-only

- **Handshake auth + per-note authorization**: covered in §5.2 — `onAuthenticate` parses the cookie, `validateJwt` (null-guarded), `resolveNoteRole`, `connection.readOnly` for viewers.
- **Presence / live cursors**: Yjs awareness via `CollaborationCursor`. Identity (`name`, deterministic `color`) is seeded **server-side** so it cannot be spoofed. Viewers publish awareness too, so they appear in the "who's viewing" list with a cursor.

### 8.4 Mid-session revocation

The 60-day JWT can't be revoked at the token layer, so revocation is enforced at the connection/data layer:

- **REST**: automatic — `AccessService` runs per request, so the next request after revocation 403s.
- **WS**: maintain a per-note **access epoch** (a counter, e.g. in Redis keyed `note:{id}:epoch`, bumped on any share change). Store it in the connection context. On a share mutation, publish the new epoch; a listener iterates the room's connections and **force-closes or downgrades to `readOnly`** any whose role no longer permits their mode. Cheaper MVP: re-resolve role on a short TTL cache in `onStoreDocument`/`beforeHandleMessage` and disconnect on mismatch. On disconnect the user's awareness entry drops automatically (cursor disappears).
- **Editor→viewer downgrade mid-session**: flip `connection.readOnly = true` server-side (the real enforcement) and broadcast a "role changed" message so the client disables editing UI.

---

## 9. Migration & Backward Compatibility

**Lazy, per-note, idempotent, reversible — gated by `Note.yjsMigratedAt`.**

- On first open over the collab transport, `onLoadDocument` checks for a `NoteYjsDoc` row. If absent, seed it **server-side, exactly once**: `Note.content` HTML → ProseMirror doc (shared `libs/editor-schema`) → `prosemirrorToYDoc(pmDoc, 'default')` (field name must match the client's `Collaboration.configure({ field: 'default' })`). Hocuspocus persists it on first `onStoreDocument`; set `yjsMigratedAt`.
- **Never seed from the client.** The current `useEditor({ content: value })` path would duplicate content into the shared doc on every client — its removal (§6) is mandatory, not optional.
- **Zero-downtime**: notes migrate on demand as they are opened; un-opened notes stay HTML-only and fully functional on the REST path. An optional offline backfill script (mirroring `apps/api/src/scripts`) can pre-seed all notes but is not required for correctness.
- **Old / non-collab clients**: once `yjsMigratedAt` is set, the REST `update()` rejects body-content writes (accepts only title/move/pin/delete) and the body is served read-only / "please refresh" to clients that never loaded the collab bundle. Un-migrated notes keep full old behavior, so a legacy client still works for everything it hasn't opened in a collab session. Migration is reversible: the HTML column is always kept current, so dropping the collab path falls back cleanly.

---

## 10. Phased Rollout Plan

Each phase ships independently useful value and is behind a flag where it touches the write path. Effort assumes one engineer familiar with the stack; ranges reflect how much embedded-entity concurrency is in scope.

### Phase 0 — Prerequisites: sharing model + WS auth seam + side-effect seam (no editing change) — **Large, ~3–5 wks**
- `NoteCollaborator` table + `AccessService` chokepoint; route all ~6 ownership where-clauses through it (audit grep). Widen `findAllForUser` + search so shared notes appear for collaborators.
- Refactor `NoteService.update` so the HTML-derivation side effects (search/preview/version/`associate*`) are callable from a **non-REST entry point** (required by every later phase).
- Reconcile ports (3100/3000/8080); add a same-origin `/api/collab` upstream to nginx and a Vite dev proxy.
- Ship sharing UI as **viewer-only ("share read-only")** first — no write-path concurrency introduced yet.
- *Risk*: missing one ownership site leaks access; mitigated by the central helper + grep.

### Phase 1 — Presence + optimistic-concurrency safety (no CRDT) — **Medium, ~2–3 wks**
- WS/SSE awareness channel: who's viewing a note.
- Thread the existing `version` into the PATCH as `expectedVersion`; server returns **409** on mismatch; client shows a save-conflict banner (reload / keep-mine, snapshotting the losing buffer). **This finally makes the `version` column do something** and closes the silent-data-loss defect — including the two-tabs case.
- Optional soft single-active-editor lock (Redis lease + heartbeat, "X is editing — take over?").
- Add the missing null-content guard in `searchService.addNote`.
- *This is the conflict-safety floor and may be the permanent answer for a personal-notes app.* It validates WS auth, presence, and Redis before any merge complexity.

### Phase 2 — CRDT prose editing behind a flag (body-only) — **Large/Hard, ~4–7 wks**
- `NoteYjsDoc` table; embedded Hocuspocus server; `libs/editor-schema`.
- Editor surgery: `StarterKit history:false`, remove the seed, provider lifecycle per noteId, Collaboration undo wired into the toolbar.
- `onStoreDocument` derives HTML via the Phase-0 seam → search/preview/version/pruners keep working.
- **Embedded entities contained**: server-authoritative (client-minted) id minting; Task gets a dedup plugin; grace window / delta-pruning extended to all four reconcilers; DataTable Tier-1 etag. Tables/tasks stay single-writer behind Phase-1 coordination.
- Flag-gated, prose-body-only; dogfood on internal notes first.

### Phase 3 — Version history + embedded-entity hardening + GA — **Large, ~3–6 wks**
- `NoteSnapshot` + restore UI (net-new — the integer `version` was never restorable). Ship **before GA** so any merge mistake is recoverable.
- DataTable per-cell concurrency decision (Tier-2 per-table Y.Doc vs keep Tier-1 etag); `RichTextCell` decision (nested CRDT vs lock-while-editing); global Dropdown-definition isolation policy.
- Multi-node readiness — `@hocuspocus/extension-redis` + nginx sticky sessions — **only if/when a second `api` replica is run.** Then remove the flag for GA.

---

## 11. Risks & Mitigations

1. **Schema-parity divergence (highest).** If the server `libs/editor-schema` differs from the client by even one attribute, rendered HTML loses node ids and the `associate*` pruners mass-soft-delete live Task/Question/Dropdown/DataTable rows. *Mitigate*: one shared schema lib; CI test that round-trips a fixture doc client↔server and asserts identical HTML/ids; soft-delete keeps a recovery window — surface undelete.
2. **Pruner mass-soft-delete.** Task/Question/Dropdown have no grace window; a lagging snapshot can wipe a collaborator's just-added rows. *Mitigate*: ship client-minted ids + delta-based pruning + a per-doc revision guard **together** (not after), so an older save can't prune newer rows; extend the 60s grace to all four.
3. **Embedded-entity edits are unmergeable.** DataTable/Task/Dropdown/RichTextCell are last-write-wins with no version check. *Mitigate*: Tier-1 etag/409 (recoverable conflict); keep single-writer behind Phase-1 coordination even after prose co-typing GA; Tier-2 per-table Y.Doc when justified.
4. **Lazy-id + copy/paste + StrictMode races.** *Mitigate*: client-minted ids embedded at insertion (no empty-id window); idempotent create keyed on a client nonce; dedup made deterministic; Task gets a dedup plugin.
5. **Dual source of truth (Y.Doc vs HTML).** *Mitigate*: Y.Doc authoritative, HTML always derived in `onStoreDocument`; clients never write HTML directly to a migrated note's body.
6. **Migration double-seed.** *Mitigate*: seed exactly once server-side in `onLoadDocument`; the client-side `content` seed removal is mandatory.
7. **WS auth / CSWSH.** httpOnly `sameSite=lax` cookie is dropped cross-origin and is CSRF/CSWSH-exposed without Origin checks. *Mitigate*: collab stays same-origin behind nginx; strict `Origin` validation; production CORS added; per-note ownership re-checked in `onAuthenticate`.
8. **History-extension conflict.** Enabling Collaboration without `StarterKit history:false` throws and the toolbar undo drives the wrong stack. *Mitigate*: covered by Phase-2 editor surgery; gated by the flag.
9. **Revocation gap.** 60-day non-revocable JWTs. *Mitigate*: enforce at the data/WS layer (per-request `AccessService` + epoch force-close), never the token; add the missing null-user guard in `validateJwt`.
10. **`searchService.addNote` null crash** (`note.content.replace` on null). *Mitigate*: add the null guard; the HTML renderer always emits at least `''`.
11. **`version` semantics change** (HTML-diff count → persist count) changes displayed numbers and double-counts if title+body both bump. *Mitigate*: body-only bumping.
12. **Multi-node split-brain.** *Mitigate*: stay single-instance through Phase 2; add Redis pub/sub + sticky sessions in Phase 3 before scaling out.
13. **Bundling.** Embedding `yjs`/`y-protocols`/`@hocuspocus/server`/`ws` in the webpack-bundled `main.js` can trip externals/dynamic-require. *Mitigate*: verify the bundle; mark native bits external.

---

## 12. Alternatives Considered

| Approach | Verdict | Why |
|---|---|---|
| **(a) Yjs CRDT + TipTap Collaboration + Hocuspocus** | **Chosen** (end state) | Only option that never loses prose keystrokes; automatic merge + offline; free awareness/cursors; per-user Yjs undo; natural substrate for real version history (snapshots); mature and TipTap-native; Redis fan-out available for later scale. Cost: largest blast radius (dual representation, WS auth, embedded-entity races) — managed by the phased plan and the server-side HTML-derivation seam. |
| **(b) Presence + soft-lock + optimistic concurrency (LWW + 409 banner)** | **Chosen as the floor / Phases 0–1; possibly the permanent answer** | Smallest change, lowest risk, ships fastest. Closes the actual demonstrable defect (silent clobber) by giving the existing `version` column a 409 path. **Preserves the single-writer invariant** the embedded-entity architecture (id-in-doc, data-in-DB, regex pruners) was built on — so it sidesteps every pruner/lazy-id/DataTable-LWW hazard. For a personal-notes app where true co-typing is rare, this may be sufficient forever. It is *not* a merge model, so it can't deliver real co-typing — hence (a) remains the documented end state. |
| **(c) Operational Transform (prosemirror-collab + custom transport)** | **Rejected** | You must write and maintain the transform/rebase server — the hardest, most bug-prone code in this space — for which there is no mature TipTap-native OSS equivalent to Hocuspocus. It buys nothing for the embedded-entity problem (identical to the CRDT case) and has weaker offline behavior. Only justified if a hard constraint forbade the Yjs binary model; nothing here does. |

**Why CRDT wins:** for the prose body, Yjs delivers conflict-free concurrent merge and offline support with a mature, TipTap-native engine and batteries-included server hooks, instead of hand-rolling OT's authority/transport layer for strictly worse offline behavior and no embedded-entity benefit. The phased plan lets us bank option (b)'s conflict safety immediately and only pay (a)'s complexity when (and if) true co-typing is a confirmed requirement.

---

## 13. Open Questions

1. **Is real-time co-typing actually a product requirement**, or is the real goal "don't silently clobber" + "see who's here"? If the latter, Phase 1 (option b) may be the permanent answer and Phases 2–3 can be deferred indefinitely.
2. **Where does Hocuspocus run** — embedded in the Nest Express process (recommended; simplest same-origin cookie auth + single container, but couples lifecycles) or a sibling process/port nginx also proxies?
3. **Live-doc persistence**: single replaced snapshot (recommended) vs append-only update log? Current model gives no crash recovery anyway — confirm single-snapshot is acceptable.
4. **Sharing grain for v1**: note-level `NoteCollaborator` only (recommended), or include `NotebookShare` inherited roles? Notebook is the natural ownership grain but multiplies resolution + revocation surface.
5. **Invite-by-email to non-existent users**: hard-require an existing account (recommended, 404) or add a pending-invite/email-sign-up flow?
6. **COMMENTER semantics**: is there a comments feature to gate, or does COMMENTER collapse to VIEWER for the body in v1 (differing only on questions)?
7. **Migrated-note legacy clients**: read-only body, forced refresh, or best-effort HTML→doc diff on REST? (Recommend read-only/forced refresh — safest.)
8. **`RichTextCell` and DataTable cells**: ship Tier-1 etag/lock first (recommended) or invest in per-table Y.Doc (Tier 2) immediately?
9. **Global Dropdown definitions**: keep the cross-note cascade on option rename/delete (current) or isolate per shared note? Product decision.
10. **Version-history UX**: snapshot cadence (every Nth persist vs time-based), retention cap, and restore-as-new-update (recommended) vs hard branch.
11. **`CollapsibleHeading` collapsed boolean**: sync between collaborators (it will, as doc state) or make per-client view state? UX, not integrity.
12. **Multi-node**: will the API ever run >1 replica? If it stays single-instance, the Phase-3 Redis-fan-out + sticky-session work can be dropped entirely.
13. **Offline edits to backend-backed plugins** (Task fields, DataTable cells made while disconnected): queue/retry via a TanStack offline mutation queue, or is doc-structure-only offline support acceptable for v1?

---

### Key files referenced

`apps/api/src/notes/notes.service.ts` · `apps/api/prisma/schema.prisma` (`Note` model) · `apps/api/src/notes/associate{Tasks,Questions,DropdownInstances,DataTables}.ts` · `apps/api/src/search/search.service.ts` · `apps/api/src/auth/{auth.guard,auth.service}.ts` · `apps/api/src/main.ts` · `apps/ui2/src/components/Editor/Editor.tsx` · `apps/ui2/src/views/note/NoteView.tsx` · `apps/ui2/src/api/notesApi.ts` · `apps/ui2/src/hooks/{useNotes,useDataTables}.ts` · editor plugins under `apps/ui2/src/components/Editor/plugins/` · `nginx.conf` · `docker-compose.yml` · `apps/ui2/vite.config.mjs`
