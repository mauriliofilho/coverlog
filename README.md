# CoverLog

Warranty cover control for car dealers: **what** service is due and **when**, **what** was done, and the **documents that prove it** — with AI doing about half the work.

One API, two apps, bilingual (English + Portuguese) from day one.

| Half           | What it does                                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Foundation** | Vehicles, customers, warranty plans with schedules, service orders with an operations checklist, proof documents, dashboard                                                                |
| **AI**         | Reads uploaded invoices/service orders and drafts the service record · builds warranty plans from contracts and maintenance tables · chat assistant grounded in dealer data (web + mobile) |

**The rule: AI proposes, staff confirm.** AI never creates or changes warranty, service or document records on its own.

## Quick start

Prerequisites: Node 24+, pnpm 12+ (`corepack enable`), Docker.

```bash
pnpm install
cp .env.example .env
docker compose up -d          # Postgres
pnpm db:migrate               # create tables
pnpm db:seed                  # demo dealer + data
pnpm dev                      # API on :4000 + web on :5173
pnpm dev:mobile               # Expo (mobile app)
```

Sign in on [http://localhost:5173](http://localhost:5173) with the seeded accounts:

| Role       | E-mail                  | Password   |
| ---------- | ----------------------- | ---------- |
| Admin      | `admin@primeauto.com`   | `demo1234` |
| Advisor    | `advisor@primeauto.com` | `demo1234` |
| Technician | `tech@primeauto.com`    | `demo1234` |
| Viewer     | `viewer@primeauto.com`  | `demo1234` |

AI features need a key: put `AI_API_KEY=<your Anthropic key>` in `.env`. Without a key the app runs normally with AI off; tests use a built-in mock provider.

## Repo map

```
docs/            product + architecture blueprint (start at docs/01-vision.md)
apps/
  api/           Hono API — auth, vehicles, plans, orders, documents, AI
  web/           Vite + React dashboard (front desk)
  mobile/        Expo app (workshop floor)
packages/
  shared/        zod schemas, warranty status logic, permissions
  i18n/          EN + pt-BR catalogs and formatters
  api-client/    typed API client used by web and mobile
```

## Scripts

| Command                                 | What it does                                     |
| --------------------------------------- | ------------------------------------------------ |
| `pnpm dev`                              | run API + web together                           |
| `pnpm dev:mobile`                       | Expo dev server (press `w` for web output)       |
| `pnpm test`                             | all unit + integration tests (no API key needed) |
| `pnpm typecheck`                        | TypeScript across the workspace                  |
| `pnpm lint`                             | Biome check (use `pnpm lint:fix` to auto-fix)    |
| `pnpm build`                            | production web build + mobile platform bundles   |
| `pnpm run ci`                           | complete local PR check (requires PostgreSQL)    |
| `pnpm db:up` / `db:migrate` / `db:seed` | database lifecycle                               |

## Contributing

Create a feature branch from `main`, then run `pnpm run ci` before opening a pull request. GitHub Actions runs the same checks with a disposable PostgreSQL service. See [CONTRIBUTING.md](CONTRIBUTING.md) for the setup and PR checklist.

## Notes

- Every record is scoped to a dealer — this is a multi-tenant system from the first line.
- Documents stay on disk behind an authorized download endpoint; a completed service order without a document is flagged **proof missing**.
- AI is opt-in per dealer, capped by monthly spend, and every call is logged with tokens and cost (Settings → AI).

## License

Copyright 2026 CoverLog contributors. Licensed under the [Apache License 2.0](LICENSE).
