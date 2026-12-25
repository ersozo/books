# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Home library app: a household shares one book collection; each member has private reading state. UI text and API error messages are in Turkish; code and comments are in English.

## Commands

Bun is the runtime, package manager and test runner (no Node).

```sh
bun install
bun run dev                          # API on :3000 + Vite on :5173 (proxies /api)
bun test                             # all tests
bun test apps/api/src/app.test.ts -t "open loan"   # one file / one test by name
bun run typecheck
bun run build                        # web bundle into apps/web/dist
bun run db:generate                  # new migration after editing apps/api/src/db/schema.ts

docker compose up -d --build                      # whole app, one container, :3000
docker compose -f compose.dev.yaml up --build     # dev with live reload, :5173
docker compose exec app bun run backup            # consistent SQLite copy in /data
```

There is no linter. The dev containers mount only sources; rebuild after changing dependencies.

## Architecture

Bun workspaces: `apps/api` (Hono 5, Drizzle, `bun:sqlite`), `apps/web` (React, Vite, TanStack Query, PWA), `packages/shared` (Zod schemas, response types, ISBN and text helpers; consumed as TypeScript source, no build step).

- **One deployable.** The production image runs the API, which also serves the built web app from `WEB_DIR` with an SPA fallback. SQLite lives in the `/data` volume. On the public server, `compose.https.yaml` (enabled through `COMPOSE_FILE` in `.env`) puts Caddy in front for TLS and unpublishes the app port.
- **The contract is `packages/shared/src/schemas.ts`.** The API validates with these schemas and the web app uses the inferred types. Adding a book field means: `bookInputSchema`, the `books` table plus a migration, and `EMPTY`, the form and the `facts` list in the web app. `PUT /api/books/:id` replaces the whole book.
- **`createApp(db, options)`** in `apps/api/src/app.ts` takes its dependencies, so tests use an in-memory database and a fake ISBN lookup via `app.request()`. Routes registered after `requireUser` need a session; only `/api/health` and `/api/auth/*` come before it.

### Things that are easy to break

- **Turkish search and sort.** SQLite is only case-insensitive for ASCII, so `books` stores `searchText`, `sortTitle` and `sortAuthor`, produced by `fold()` in `derivedColumns()` (`routes/books.ts`). Any write path must set them, and changing `fold()` or the searched fields requires recomputing existing rows.
- **Migrations run at startup with foreign keys off** (`db/index.ts`), because SQLite table rebuilds would otherwise cascade-delete child rows.
- **Reading state is per user** (`readings`, keyed by user and book; no row means unread). Never return another user's row.
- **Loans:** a partial unique index allows one open loan per book; returned loans are kept as history.
- **ISBNs** are stored as ISBN-13 digits through `normalizeIsbn()`. They are optional and not unique, since a household may own several copies.
- **Session cookies** are `Secure` only when the request (or `X-Forwarded-Proto`) is HTTPS, so plain-HTTP LAN access works.
- **Web cache:** all library queries sit under the `"books"` key; call `refreshBooks()` after a mutation.
- **Barcode scanning** needs HTTPS or localhost. The zxing WASM file is self-hosted through the `?url` import in `Scanner.tsx`; without that override it loads from a public CDN.
- **ISBN lookup** uses Open Library. Google Books is added only when `GOOGLE_BOOKS_API_KEY` is set, because it rejects keyless requests.
