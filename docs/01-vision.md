# 01 — Vision

## Problem

A new car leaves the dealership with warranty cover that demands scheduled maintenance: at X km or Y months, this service must be done **and proven** with documents. Today that control lives in paper service booklets, scattered spreadsheets and the dealer's memory. The result:

- **Missed services** — nobody tracked what was due, and the customer's warranty claim is later denied for lack of maintenance.
- **Lost proof** — the work was done, but the invoice or service order was never filed, so the coverage can't be demonstrated.
- **Slow, manual data entry** — retyping workshop documents into spreadsheets is exactly the work nobody has time for.

## The product

CoverLog is a dealer-side control panel for warranty cover. Three core functions:

1. **When and what** — every covered vehicle carries a maintenance schedule: what is due at which mileage or month.
2. **What was done** — service orders record the operations performed, the odometer, the date and who did them.
3. **Prove it** — invoices, service orders and photos are attached as documents; a completed service without a document is flagged **proof missing**.

## Where AI changes the game

The reason dealers don't keep this control is **data entry**. AI removes it:

- **Photograph or upload a document → get a service record.** AI reads the invoice or service order (date, odometer, operations, costs), drafts the record, staff confirm. Seconds instead of minutes.
- **Build a plan from the contract.** AI reads the warranty contract / maintenance table and drafts the whole plan — covered items, schedule, limits — for staff to review.
- **Ask, don't dig.** A chat assistant grounded in the dealer's own data answers "which vehicles are overdue?" and drafts the customer message in English or Portuguese.

**The rule everywhere: AI proposes, staff confirm.** AI never writes warranty, service or document records by itself — it produces editable drafts. Every flow also works with AI switched off.

## Who it's for

Car dealers and workshops that sell vehicles with warranty or maintenance cover — new-car dealers, used-car dealers with extended warranties, service-contract resellers. First release targets the **dealer's own staff** (service advisor, technician, manager); customer and warranty-provider access come later.

## What they use today

- Paper service booklet + filing cabinet (the incumbent).
- Generic spreadsheets — no schedule logic, no document link, no AI.
- Full DMS platforms — powerful, expensive, slow to adopt, and warranty maintenance is a corner of them, not the focus.

CoverLog's wedge: the focused loop **due → done → proven**, with AI making it cheap to keep up to date.

## Success metrics (first 90 days with pilot dealers)

- % of covered vehicles with a complete schedule (target > 90%).
- % of completed services with attached proof documents (target > 85%).
- % of overdue services at any moment (target < 10%, and falling).
- Time to create a service record from a document photo (target < 1 minute with AI).
- AI draft acceptance rate (how often staff approve without edits — measures extraction quality).

## Assumptions to validate

1. Dealers will keep schedules current if updating one is a 30-second act (the AI hypothesis).
2. Proof documents are usually already photographed or PDF — they just need to be linked.
3. The dealer staff role that benefits most (advisor) is the one with a desk and a browser; technicians are mobile — hence two apps.
4. Warranty terms vary per plan but are expressible as mileage/month rules; contracts beyond that shape are out of MVP scope.
5. Compliance: the app records and proves maintenance; it does not interpret the law. Warranty requirements are configured per plan.
