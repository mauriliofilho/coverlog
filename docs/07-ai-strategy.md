# 07 — AI strategy

## Principle

**AI proposes, staff confirm.** Every AI capability ends in a _reviewable draft_ (or a copyable text), checked by a human before anything is written to warranty/service/document records. v0.1 supports approve/reject; draft editing is planned for v0.2. The whole product works with AI switched off.

## Capabilities in v0.1

| Capability          | Input                                                             | Output                                                                                                                                                                     | Human step                                                                          |
| ------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **Document reader** | Invoice / service order (PDF or photo), batch-capable             | `service_record` draft: classification + date, odometer, VIN, plate, workshop, order number, operations (with costs), totals — each field with confidence + verbatim quote | Approve (creates completed order, links document, fulfills schedule item) or Reject |
| **Plan builder**    | Warranty contract / maintenance table + plan start date & mileage | `warranty_plan` draft: cover period, deductible, covered items, schedule (items + operations) with confidence/quote                                                        | Approve (creates plan; can save as template) or Reject                              |
| **Assistant**       | Question (EN or pt-BR), page context, thread history              | Streaming answer from dealer tools; copyable customer-message drafts (due service / overdue / plan expiring)                                                               | Staff copy/sends manually                                                           |

Out (roadmap): AI proof audit, voice notes, dashboard insights.

## Architecture

- **Provider layer** (`apps/api/src/ai/provider.ts`): `AI_PROVIDER=anthropic` (default) or `mock`. The mock returns recorded answers so the full test suite runs without a key or cost.
- **Jobs**: AI work runs as background jobs (`ai_job`: queued → running → succeeded/failed) producing drafts (`ai_draft`). Clients poll `GET /api/ai/jobs/:id`. The assistant streams directly (not a job).
- **Cost control**: every call is logged (`ai_call_log`: tokens, cost estimate, latency). Per-dealer monthly cap in USD; calls beyond the cap are refused with a clear error. Photos are downscaled before sending to cut tokens.
- **Prompt/parse**: structured extraction via zod schemas from `packages/shared`; the API re-validates every AI payload — a malformed AI answer becomes a failed job, never bad data.

## Privacy

- AI is **opt-in per dealer** and off until enabled in Settings (and a key exists).
- Only documents staff explicitly send (tick "Read with AI") leave the dealer's machine.
- Prompts strip personal identifiers: customer names, tax IDs, addresses, phones are never included.
- Where data goes: the configured provider (Anthropic by default) over HTTPS; documents are sent per-call and not retained by us beyond the file itself.
- The assistant sees only the caller's dealer's records, via scoped tools.

## Evaluation (live, December 2026)

`pnpm ai:eval` generates a rendered invoice image and pushes it through the real pipeline (upload → job → extraction → draft), then scores the fields against expected values.

**Run 1 — OpenRouter free model** (`nvidia/nemotron-3.5-super-vl:free`, provider `openrouter`):

| Field            | Result                                            |
| ---------------- | ------------------------------------------------- |
| serviceDate      | ✓ 2026-12-05                                      |
| odometer         | ✓ 35200                                           |
| plate            | ✓ ABC1D23                                         |
| operations count | ✓ 3                                               |
| total            | ✓ $155.00                                         |
| vin              | ✗ one character misread (9BWZ**A**Z vs 9BWZ**Z**) |
| workshop         | ~ extra suffix ("Ltd")                            |
| orderNumber      | ✗ null                                            |

**Score: 5/8 fields · latency ~38 s/document · cost $0** (free tier).

Findings and mitigations (all shipped):

- **The critical field (VIN) was the one misread.** The system already defends against this: vehicle matching falls back VIN → plate (which the model got right) → upload context, and low-confidence fields are flagged in review with their verbatim quote. Roadmap: ISO 3779 VIN checksum validation client-side.
- **Free models ignore `response_format`/structured output.** The gateway now puts the JSON schema in the prompt and parses the response itself — provider-agnostic, works with any OpenAI-compatible model.
- **System fields must never come from the model.** `documentId` and `vehicleMatch` are injected by the handler, not extracted — this was a real failure before the split.
- **429 rate-limits on shared free pools** are frequent; the provider layer retries with a fallback model list.
- Latency (~38 s) is acceptable for a background job (the UI polls), but a paid model is expected to cut it several-fold.

With an Anthropic key (`AI_PROVIDER=anthropic`), the same eval runs unchanged — the prompt and pipeline are provider-agnostic. Accuracy and latency figures for Claude should be recorded here on the next run.

## Risks and mitigations

| Risk                                   | Mitigation                                                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Wrong extraction becomes wrong records | Draft-only flow; confidence flags; verbatim quotes; approval required; tests assert approval side-effects |
| Cost runaway                           | Monthly cap, per-call logging, image downscaling, small model default                                     |
| Provider outage                        | Manual flows always available; failed jobs are retryable; clear errors                                    |
| Hallucinated fields                    | Structured output + re-validation; quotes let staff verify against the document                           |
| Privacy concerns                       | Opt-in, identifiers stripped, documented data flow (this file + Settings → AI)                            |
