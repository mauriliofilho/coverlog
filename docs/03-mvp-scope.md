# 03 — MVP scope

Version **v0.1** = the first runnable product: one API, web dashboard, mobile app, bilingual EN/pt-BR.

## In scope

### Accounts & tenancy

- Email + password sign-in; sessions (cookie on web, token on mobile); 4 roles (ADMIN, ADVISOR, TECHNICIAN, VIEWER).
- Multi-dealer data isolation; team management by ADMIN (create users, assign role, remove).
- Dealer settings: name, locale, units (km/mi), currency; AI settings: enable, monthly spend cap, usage view.

### Foundation

- Customers CRUD; vehicles CRUD with plate/VIN/make/model/year/current mileage.
- Warranty plans: type, period (dates), mileage limits, deductible, covered items, schedule items with operations (due at mileage and/or months from start). Create from scratch or from a reusable template; cancel a plan.
- Templates: save an approved plan shape as a dealer template; CRUD.
- Service orders: opened from a schedule item (operations pre-filled) or free; operations checklist, odometer, statuses `scheduled → in_progress → completed` (+ `cancelled`); completed orders linked to their schedule item.
- Documents: upload PDF/JPEG/PNG/WebP ≤ 15 MB; type (contract, service order, invoice, inspection report, photo, receipt, other); linked to vehicle + optionally order/plan; authorized download; delete. **Proof missing** flag on completed orders without documents.
- Dashboard: vehicles under cover, due in 30 days, overdue, proof missing, plans expiring; upcoming + overdue lists.
- Both languages everywhere; units and currency per dealer.

### AI (all behind "AI proposes, staff confirm")

- AI platform: opt-in per dealer, monthly spend cap, per-call logging (model, tokens, cost, latency), background jobs with polling, drafts with per-field confidence + source quotes + warnings, mock provider for tests/offline dev.
- **Document reader**: classify + extract date, odometer, VIN, plate, workshop, order number, operations, totals; vehicle matching (VIN → plate → upload context); batch read; draft → review → approve creates a completed service order linked to the document.
- **Plan builder**: from warranty contract / maintenance table documents + start date & mileage; drafts covered items + schedule; editable review; approve creates the plan; save approved plan as template.
- **Assistant**: saved threads; streaming replies; tools over dealer data (search vehicles, cover status, due services, orders, documents); draft customer messages (due service, overdue, plan expiring) in EN or pt-BR as copyable output; page context (vehicle/order) on web.

## Out of scope (v0.1) → see 06-roadmap.md

AI proof audit, voice notes, AI dashboard insights · customer or warranty-provider access · sending messages (WhatsApp/email) · notifications/reminders · S3 storage · billing/subscriptions · offline mode · native store builds · OCR fallback for scanned PDFs without a text layer beyond the AI's own vision.

## User stories (acceptance-checked in tests)

| #   | Story                                        | Done when                                                                                                                         |
| --- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Advisor creates vehicle + plan from template | Vehicle page shows schedule with statuses; template's items and operations copied                                                 |
| S2  | Advisor sees what's due                      | Dashboard counts match seeded data; overdue list correct at current date                                                          |
| S3  | Technician completes an order                | Operations ticked, odometer recorded, status completed; linked schedule item shows completed                                      |
| S4  | Staff attaches proof                         | Upload succeeds (pdf/jpg/png/webp), download requires session, proof-missing flag clears                                          |
| S5  | Advisor reads a document with AI             | Job queued → draft with fields; approve creates completed order linked to document + schedule fulfilled; reject leaves no records |
| S6  | Advisor builds a plan from contract          | Draft plan (items + schedule) editable; approve creates active plan on the vehicle                                                |
| S7  | Advisor asks assistant                       | Answer only from own dealer data; other dealer's data invisible; message draft copyable                                           |
| S8  | ADMIN manages AI                             | Cap blocks calls when reached; usage shows calls/tokens/cost; disabling AI returns 403                                            |
| S9  | Non-English works                            | pt-BR UI complete; EN/pt-BR key parity test passes                                                                                |
| S10 | Dealers isolated                             | Every list/endpoint returns only the caller's dealer's records                                                                    |
