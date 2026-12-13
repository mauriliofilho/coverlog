# 02 — Personas and flows

## Roles

| Role           | Who                             | What they do                                                                                                    |
| -------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **ADMIN**      | Dealer manager                  | Everything: settings, team, templates, plans, plus AI settings and usage                                        |
| **ADVISOR**    | Service advisor (the core user) | Customers, vehicles, plans, service orders, documents, runs AI, reviews and approves drafts, uses the assistant |
| **TECHNICIAN** | Workshop floor                  | Mobile app: today's orders, checklist, odometer, status, capture documents (camera/PDF), read them with AI      |
| **VIEWER**     | Manager/owner who just looks    | Read-only on everything                                                                                         |

Technicians work on phones; advisors and admins work on the web dashboard. Both apps speak the same API and both languages.

## Journeys

### J1 — Set up a vehicle with cover (web, advisor)

1. Create the customer, then the vehicle (make/model/year/plate/VIN, current mileage).
2. **Create plan**: from scratch, from a reusable template, or **from documents** (AI) — upload the warranty contract and/or maintenance table, give the plan start date and mileage, and AI drafts covered items + schedule in an editable table.
3. Review, adjust, approve → the vehicle now has a live cover with a schedule timeline.

### J2 — See what's due (web dashboard, advisor)

1. Dashboard tiles: services due in 30 days, overdue, proof missing, plans expiring.
2. Lists of upcoming and overdue services with vehicle, customer and what's due.
3. From an overdue item: create the service order (operations pre-filled from the schedule).

### J3 — Record a service in the workshop (mobile, technician)

1. Home: today's orders, or search by plate/VIN.
2. Open the order: tick operations as done, record the final odometer, change status.
3. Capture the proof: camera, photo library or PDF → attach to the order.
4. Optionally tick **Read with AI**: the document is queued, read, and comes back as a draft of the service record to confirm.

### J4 — Read a document with AI (either app)

1. Upload (or photograph) an invoice/service order; tick "Read with AI" — or press it later on any document.
2. The AI Review queue (web) / review screen (mobile) shows the document beside the extracted fields: date, odometer, VIN, plate, workshop, order number, operations with costs, totals. Low-confidence fields are flagged with the source quote.
3. Staff edit and **approve** → a completed service order is created and linked to the document, the schedule item is fulfilled. Or **reject** → nothing changes.

### J5 — Check cover health & message the customer (web, advisor)

1. Vehicle page: cover summary, schedule progress, history, documents.
2. Assistant panel: "draft a message for Mrs. Costa about the 40,000 km service, in Portuguese" → copyable draft grounded in the real data.
3. Documents list: everything filed, filterable — the proof binder, digital.

## Anti-flows (explicitly out of the first release)

- The customer never logs in; the dealer speaks for them.
- AI never sends messages, never files documents, never changes plans — it drafts; staff act.
- The app does not decide warranty legality; it records and proves.
