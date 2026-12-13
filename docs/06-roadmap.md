# 06 — Roadmap

## v0.1 — this repo (done)

Foundation: auth + roles + multi-tenancy, customers, vehicles, warranty plans (schedule, covered items), templates, service orders, proof documents (signature-checked uploads, authorized download), dashboard, bilingual EN/pt-BR, web dashboard + mobile workshop app.
AI: document reader → service-record drafts, plan builder → warranty-plan drafts, streaming assistant grounded in dealer data; jobs/drafts/review queue, per-dealer opt-in, monthly cost cap, call logging, mock provider for keyless testing.
Verified: 30 API integration tests + 30 unit tests, workspace typecheck/lint, production web build, and mobile web/iOS/Android bundle exports. A fresh migrated/seeded database passed API and Chrome smoke checks covering anonymous redirect, login/logout, dashboard, and the seeded vehicle list. Live extraction scored 5/8 fields on a free OpenRouter vision model (see 07).

## v0.2 — hardening (next)

- Draft editing in the review screen (today: approve/reject only) and re-reading with a different model on low confidence.
- Service-order → customer-message drafts from the assistant wired into the order page.
- E-mail/WhatsApp sending of the assistant's drafts (today: copy only).
- S3 storage behind the existing `lib/storage.ts` interface.
- Exponential backoff for AI provider 429 responses (model fallback already shipped).
- pnpm CI script (`pnpm ci`): install, migrate, seed, test, typecheck, lint, build — plus a GitHub Actions workflow.

## v1.0 — product

- Billing per dealer (Stripe) with trial plans.
- Customer-facing portal (read-only: cover status, schedule, proof documents).
- Warranty-provider role with claims review (approve/reject claim evidence).
- AI proof audit (chosen out of v0.1): automated cross-check of document vs schedule vs odometer, "coverage health" report per plan.
- Notifications: due-soon e-mail/SMS/WhatsApp per dealer locale.
- Offline-first mobile order editing.
- Native builds via EAS, push notifications.

## Open decisions

- Anthropic paid model vs free OpenRouter models as the default provider — accuracy of VIN/total extraction favors paid; cost favors free. The gateway is provider-agnostic, so it's a settings choice.
- Whether plan-from-documents approval should always require a second reviewer (ADVISOR drafted, ADMIN approves) or single-role approval is enough.
- VIN validation checksum (ISO 3779) client-side before matching — cheap and catches model misreads earlier.
- pt-BR and en UI copy review by a native reviewer (machine-translated today).
