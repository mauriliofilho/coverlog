# 04 — Data model

Every table carries `id uuid`, `dealer_id uuid` (except dealer/user/session), `created_at`, `updated_at` (timestamptz, not null). All dealer-owned rows are scoped by `dealer_id` — isolation is enforced in every query, not by convention.

## Entities

| Table                           | Purpose                | Key fields                                                                                                                                                                                                                                                               |
| ------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `dealer`                        | Tenant + settings      | name, slug, locale `en`\|`pt-BR`, currency, units `km`\|`mi`, `ai_enabled`, `ai_monthly_cost_cap_usd` (null = no cap)                                                                                                                                                    |
| `user`                          | Login identity         | name, email (unique), password_hash (scrypt)                                                                                                                                                                                                                             |
| `membership`                    | user ↔ dealer + role   | role `ADMIN`\|`ADVISOR`\|`TECHNICIAN`\|`VIEWER`, unique (dealer, user)                                                                                                                                                                                                   |
| `session`                       | Auth sessions          | user_id, token_hash (sha256, unique), expires_at                                                                                                                                                                                                                         |
| `customer`                      | Vehicle owner          | name, phone, email, tax_id, notes                                                                                                                                                                                                                                        |
| `vehicle`                       | The covered asset      | customer_id?, make, model, year, plate?, vin?, current_mileage, sold_at? — plate/vin unique per dealer when present                                                                                                                                                      |
| `warranty_plan`                 | Cover on a vehicle     | vehicle_id, name, type `dealer_warranty`\|`extended`\|`maintenance`, start_date, end_date?, start_mileage, mileage_limit?, deductible?, notes, status `active`\|`cancelled`                                                                                              |
| `covered_item`                  | What the plan covers   | plan_id, name, category, notes                                                                                                                                                                                                                                           |
| `schedule_item`                 | One maintenance slot   | plan_id, title, description, due_mileage?, due_months?, due_date? (from months at creation), sort_order — status is **computed**                                                                                                                                         |
| `schedule_operation`            | What a slot requires   | schedule_item_id, name, category, part_number?, quantity, notes?                                                                                                                                                                                                         |
| `service_template` / `_item`    | Reusable plan shape    | template: name, description; item: title, description, due_mileage?, due_months?, sort_order, operations jsonb                                                                                                                                                           |
| `service_order`                 | Work performed         | vehicle_id, plan_id?, schedule_item_id?, number, status `scheduled`\|`in_progress`\|`completed`\|`cancelled`, opened_at, completed_at?, odometer?, notes, created_by                                                                                                     |
| `service_order_item`            | Order checklist        | order_id, name, category, part_number?, quantity, done, notes?                                                                                                                                                                                                           |
| `document`                      | Proof files            | vehicle_id, order_id?, plan_id?, type `warranty_contract`\|`service_order`\|`invoice`\|`inspection_report`\|`photo`\|`receipt`\|`other`, file_name, mime_type, size_bytes, storage_path (secret), checksum, uploaded_by, `ai_state` `unread`\|`queued`\|`read`\|`failed` |
| `ai_job`                        | One AI task            | type `extract_service_record`\|`build_plan`, status `queued`\|`running`\|`succeeded`\|`failed`, document_ids jsonb, context jsonb, error?, draft_id?                                                                                                                     |
| `ai_draft`                      | AI proposal to confirm | type `service_record`\|`warranty_plan`, status `pending`\|`approved`\|`rejected`, payload jsonb (zod-validated), warnings jsonb, approved_as jsonb?, approved_by?                                                                                                        |
| `ai_call_log`                   | Cost/accounting        | purpose, provider, model, input/output tokens, cost_usd, latency_ms, ok, error?                                                                                                                                                                                          |
| `assistant_thread` / `_message` | Saved chats            | thread: title, context jsonb; message: role, parts jsonb                                                                                                                                                                                                                 |

## Status logic (computed, never stored)

`packages/shared/src/warranty.ts` — pure functions over: due_mileage/due_months/due_date, plan start_date, vehicle current_mileage, today, and the linked completed order (a schedule item is _completed_ when a completed order references it).

```
completed  ← completed order linked
overdue    ← not completed ∧ (due_date < today ∨ current_mileage ≥ due_mileage)
due_soon   ← not completed ∧ (due_date ≤ today+30d ∨ due_mileage − mileage ≤ 1500 km / 900 mi)
upcoming   ← otherwise
```

Plan health: `expired` (past end_date or over mileage_limit) · `at_risk` (any item overdue) · `due_soon` (any item due soon) · `on_track`. Plan expiry is also surfaced on the dashboard as "plans expiring" (end_date within 30 days).

Proof rule (plain SQL, not AI): completed order with zero documents ⇒ **proof missing**.

## Permissions matrix

Actions (columns) × roles (rows): `R` read · `W` write/create · `—` denied.

| Action                                       | ADMIN | ADVISOR | TECHNICIAN                                 | VIEWER |
| -------------------------------------------- | ----- | ------- | ------------------------------------------ | ------ |
| Customers, vehicles, plans, templates        | R+W   | R+W     | R                                          | R      |
| Service orders (status, checklist, odometer) | R+W   | R+W     | R+W                                        | R      |
| Documents (upload, delete)                   | R+W   | R+W     | W (upload only; deletion is ADVISOR/ADMIN) | R      |
| Run AI (extract, plan build)                 | W     | W       | W                                          | —      |
| Approve/reject drafts                        | W     | W       | —                                          | —      |
| Dealer settings, team, AI settings, usage    | W     | R usage | —                                          | —      |
| Assistant                                    | W     | W       | W                                          | —      |

## AI drafts — payload shapes (zod, in `packages/shared`)

- `service_record`: document_id, vehicle_match {strategy `vin`\|`plate`\|`upload_context`, vehicle_id?}, doc_class, service_date?, odometer?, vin?, plate?, workshop?, order_number?, operations[] {name, category, part_number?, quantity?, cost?}, totals {currency?, total?}, plus per-field `confidence` (0–1) and `quote` (verbatim source text), and top-level `warnings[]`.
- `warranty_plan`: name, type, period {start_date, end_date?}, mileage {start, limit?}, deductible?, covered_items[], schedule[] {title, description?, due_mileage?, due_months?, operations[]} with the same confidence/quote scheme.

Approval side-effects: `service_record` approved → create completed `service_order` (+ items) linked to schedule item (if matched) and document; `warranty_plan` approved → create `warranty_plan` + covered_items + schedule (+ operations) and optionally a `service_template`.
