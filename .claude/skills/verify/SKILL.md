---
name: verify
description: Launch and drive this app (NestJS api + Vite ui2) end-to-end in a headless browser to verify a change against the real UI.
---

# Verifying changes in the notes app

## Launch

1. Services: `docker compose up -d db typesense redis` (Postgres 5432, Typesense 8108). The dev DB has real data — create a throwaway user instead of touching it.
2. Dev servers: `npm run dev` in the background, wait for `Local:` (UI http://localhost:5173) and `Nest application successfully started` (API — check the log for the port; it has run on 3100 despite CLAUDE.md saying 3000). Vite proxies `/api` to the API, so drive everything through :5173.

## Drive (headless browser)

No Playwright in the repo, but browser binaries are cached. In a scratch dir:
`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install playwright-core@1.55.0`, then
`chromium.launch({ executablePath: '<home>/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome' })`
(`find ~/.cache/ms-playwright -name chrome` for the current path).

Seed state through the API with the page's own cookie jar (`page.request` shares auth with the browser):

- Sign up a throwaway user: `POST /api/auth/sign-up` `{ email, firstName, password }` — **firstName must be ≥ 2 chars**; sets the jwt cookie.
- Notebook: `POST /api/notebooks` `{ title }` (field is `title`, not `name`).
- Note: `POST /api/notebooks/:notebookId/notes` `{ title, content }` (notes are created under a notebook; there is no `POST /notes`).
- Data table: `POST /api/data-tables` `{ noteId }`, then embed with `PATCH /api/notes/:id` content containing `<datatable tableid="…"></datatable>`.
- Share: `POST /api/notes/:id/share` → `{ shareToken, shareUrl }`; public HTML at `GET /api/share/:token`.

Open `http://localhost:5173/notes/:id` and wait for the feature's selector.

## Gotchas

- mui-tiptap applies `.ProseMirror table { display: block }` — any table-layout-dependent CSS inside the editor needs an explicit `display: table` reset (the data table has one in `Editor/styles.scss`).
- Capture `PATCH /data-tables/:id` bodies via `page.on('request')` to assert persistence; edits debounce ~450 ms, so wait ~700 ms before asserting.
- A stale `notes-api-1` docker container may be crash-looping (MODULE_NOT_FOUND); it's the containerized build on port 10100, unrelated to `npm run dev`.
- Clean up throwaway users afterwards (delete their rows via `docker exec notes-db-1 psql -U griffin -d notes`, child tables first), or at least say you left them.
