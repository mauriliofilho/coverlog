# 05 — Architecture

## Stack

| Layer        | Technology                                 | Version             |
| ------------ | ------------------------------------------ | ------------------- |
| API          | Hono on Node (tsx in dev)                  | Node 24 · Hono 4    |
| Database     | PostgreSQL (Docker Compose)                | 18                  |
| ORM          | Drizzle (programmatic migrator)            | 0.45 / kit 0.31     |
| Query layer  | postgres.js                                | 4                   |
| Validation   | zod, shared by API and clients             | 4                   |
| Web          | Vite + React SPA, React Router data router | Vite 8 · React 19.3 |
| Mobile       | Expo (React Native) + Expo Router          | SDK 58              |
| Server state | TanStack Query                             | 5                   |
| AI           | Vercel AI SDK with provider adapters       | ai 7                |
| Styling      | Tailwind CSS (web)                         | 4                   |
| Tests        | Vitest (unit + API integration)            | 5                   |
| Lint/format  | Biome                                      | 2                   |

## Monorepo layout

pnpm workspaces: `apps/*` (api, web, mobile) and `packages/*` (shared, i18n, api-client).

- `packages/shared` — the contract: zod schemas for every endpoint and AI draft, warranty status logic (pure functions), the permission matrix. Types flow from here into API validation and both clients.
- `packages/i18n` — EN + pt-BR catalogs; key parity enforced by TypeScript (`Record<CatalogKey, string>`), plus a unit test. `Intl`-based date/number/currency formatters.
- `packages/api-client` — a thin fetch wrapper (login/logout/upload, cookie + bearer auth, normalized `ApiError` with stable `code`s) used as-is by web and mobile.
- `apps/api` — Hono app; `src/app.ts` mounts all route modules and exports the app for serving and integration tests.
- `apps/web` — Vite SPA; dev server proxies `/api` to the API so cookie sessions stay same-origin.
- `apps/mobile` — Expo Router app; sessions via bearer token in `expo-secure-store`.

## Auth

- E-mail + password; scrypt hashes (Node `crypto`, no native deps).
- Opaque session tokens, stored hashed (sha256); 30-day expiry; login rate-limited per IP (8 failures / 10 min).
- Web: HttpOnly cookie (`coverlog_session`). Mobile: `Authorization: Bearer` from secure storage. `auth` middleware resolves both into `c.var.auth` (identity + membership + dealer settings).
- Permissions: `can(role, action)` matrix in shared, enforced by `requirePerm(action)` middleware.

## Multi-tenancy

Every dealer-owned row carries `dealer_id`, and **every** query filters by it — including lookups by id (404, not a leak), file downloads, AI jobs and assistant tools. Integration tests assert cross-dealer access returns 404/403 and list endpoints only return the caller's dealer rows.

## Documents

- Uploaded files are magic-byte-sniffed (PDF/JPEG/PNG/WebP), max 15 MB, stored on local disk under `STORAGE_DIR` with random `uuid/uuid` paths; the path never comes from user input and is resolved with a root-prefix guard.
- Download goes through an authorized endpoint only (`GET /api/documents/:id/download`), never a public path.
- A completed service order with zero linked documents is flagged **proof missing** (plain SQL, not AI).

## AI layer

- **Provider-agnostic gateway** (`apps/api/src/ai/gateway.ts`): structured extraction is done by putting the JSON schema **in the prompt** and parsing the response text — free/alternative models often ignore native `response_format`, so nothing depends on it. `AI_PROVIDER=anthropic` (Claude via `@ai-sdk/anthropic`), `openrouter` (any OpenAI-compatible model via `@ai-sdk/openai-compatible`), or `mock` (recorded answers; tests and offline dev need no key).
- **Jobs + drafts**: every AI task is a job (`queued → running → succeeded/failed`) producing a reviewable draft with per-field confidence and verbatim quotes. AI never writes to warranty/service/document records — approval (`draft:review` permission) creates the records in a transaction.
- **System fields injected, never asked**: `documentId` and `vehicleMatch` are set by the handler (match by VIN → plate → upload context), so a wrong/missing model answer cannot corrupt them.
- **Cost control**: every call logged (`ai_call_log`: provider, model, tokens, latency, estimated USD). Per-dealer monthly cap (`ai_monthly_cost_cap_cents`, 0 = no cap); calls are refused past it. AI is opt-in per dealer and off by default.
- **Assistant**: saved threads; `streamText` with a grounded system prompt (a personal-data-free snapshot of the caller's dealer) and SSE streaming via `createUIMessageStreamResponse`. On `mock`, a canned answer streams so the UI is testable offline.

## Local development & deployment notes

- `docker compose up -d db` → Postgres 18 (volume at `/var/lib/postgresql`, the layout the 18+ image requires).
- `pnpm db:migrate && pnpm db:seed` → schema + demo world. Tests: `pnpm test` (integration tests run against the isolated `coverlog_test` database, reset at the start of each run and reseeded per test file).
- Web dev: `pnpm dev` (API :4000 + web :5173 with `/api` proxy). Mobile: `pnpm dev:mobile`, press `w` for web output.
- Production shape: SPA static build behind any static host; API behind a reverse proxy with `WEB_ORIGIN` set to the real origin (CORS `credentials: include`). Swap `STORAGE_DIR` for S3 in `lib/storage.ts` (single interface), and set `AI_PROVIDER`/`AI_MODEL` per environment.
- Native builds (`eas build`) and push notifications are roadmap items, not part of this repo's flow.
