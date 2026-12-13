import {
  approveDraftInput,
  extractInput,
  planExtractInput,
  type ServiceRecordDraft,
  serviceRecordDraft,
  type WarrantyPlanDraft,
  warrantyPlanDraft,
} from '@coverlog/shared'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { aiConfigured } from '../ai/provider.ts'
import { enqueueDocumentExtraction, enqueuePlanBuild, runJob } from '../ai/queue.ts'
import { assertWithinCap, monthUsage } from '../ai/usage.ts'
import { type AppEnv, auth, requirePerm } from '../auth/middleware.ts'
import type { AuthInfo } from '../auth/session.ts'
import { db } from '../db/client.ts'
import {
  aiDrafts,
  aiJobs,
  coveredItems,
  documents,
  scheduleItems,
  serviceOrderItems,
  serviceOrders,
  warrantyPlans,
} from '../db/schema.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'
import { nextOrderNumber } from '../lib/order-number.ts'
import { insertSchedule, todayIso } from './plan-view.ts'

export const aiRoutes = new Hono<AppEnv>()

aiRoutes.use('*', auth)

/** Gate for every AI entry point: provider configured, dealer opted in, within cap. */
function requireAiReady(a: AuthInfo): void {
  if (!aiConfigured()) {
    throw new ApiError(403, 'ai_disabled', 'AI is not configured on this server')
  }
  if (!a.aiEnabled) {
    throw new ApiError(403, 'ai_disabled', 'AI is not enabled for this dealership')
  }
}

async function ownedDocuments(dealerId: string, documentIds: string[]): Promise<void> {
  const rows = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.dealerId, dealerId), inArray(documents.id, documentIds)))
  if (rows.length !== documentIds.length) {
    throw new ApiError(404, 'not_found', 'One or more documents were not found')
  }
}

aiRoutes.post('/extract', requirePerm('ai:run'), validate('json', extractInput), async (c) => {
  const a = c.get('auth')
  requireAiReady(a)
  await assertWithinCap(a.dealerId, a.aiMonthlyCostCapCents)
  const { documentIds } = c.req.valid('json')
  await ownedDocuments(a.dealerId, documentIds)
  const { jobId } = await enqueueDocumentExtraction(a, documentIds)
  await runJob(jobId)
  return c.json({ jobId }, 202 as 200)
})

aiRoutes.post(
  '/plan-extract',
  requirePerm('ai:run'),
  validate('json', planExtractInput),
  async (c) => {
    const a = c.get('auth')
    requireAiReady(a)
    await assertWithinCap(a.dealerId, a.aiMonthlyCostCapCents)
    const body = c.req.valid('json')
    await ownedDocuments(a.dealerId, body.documentIds)
    const { jobId } = await enqueuePlanBuild(a, body.documentIds, {
      vehicleId: body.vehicleId,
      startDate: body.startDate,
      startMileage: body.startMileage,
    })
    await runJob(jobId)
    return c.json({ jobId }, 202 as 200)
  },
)

aiRoutes.get('/jobs/:id', async (c) => {
  const { dealerId } = c.get('auth')
  const job = (
    await db
      .select()
      .from(aiJobs)
      .where(and(eq(aiJobs.dealerId, dealerId), eq(aiJobs.id, c.req.param('id'))))
      .limit(1)
  ).at(0)
  if (!job) throw new ApiError(404, 'not_found')
  return c.json({ job })
})

const draftListQuery = z.object({
  type: z.enum(['service_record', 'warranty_plan']).optional(),
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
})

aiRoutes.get('/drafts', validate('query', draftListQuery), async (c) => {
  const { dealerId } = c.get('auth')
  const q = c.req.valid('query')
  const filters = [eq(aiDrafts.dealerId, dealerId)]
  if (q.type) filters.push(eq(aiDrafts.type, q.type))
  if (q.status) filters.push(eq(aiDrafts.status, q.status))
  const rows = await db
    .select()
    .from(aiDrafts)
    .where(and(...filters))
    .orderBy(desc(aiDrafts.createdAt))
    .limit(100)
  return c.json({ drafts: rows })
})

aiRoutes.get('/drafts/:id', async (c) => {
  const { dealerId } = c.get('auth')
  const draft = (
    await db
      .select()
      .from(aiDrafts)
      .where(and(eq(aiDrafts.dealerId, dealerId), eq(aiDrafts.id, c.req.param('id'))))
      .limit(1)
  ).at(0)
  if (!draft) throw new ApiError(404, 'not_found')

  const job = (await db.select().from(aiJobs).where(eq(aiJobs.id, draft.jobId)).limit(1)).at(0)
  const docIds = job?.documentIds ?? []
  const docs = docIds.length
    ? await db
        .select({
          id: documents.id,
          fileName: documents.fileName,
          mimeType: documents.mimeType,
          type: documents.type,
          vehicleId: documents.vehicleId,
        })
        .from(documents)
        .where(inArray(documents.id, docIds))
    : []
  return c.json({ draft, documents: docs })
})

/** Fulfilled schedule slot for an approved service record: the latest slot at
 * or below the recorded odometer that no completed order covers yet. */
async function findScheduleToFulfill(
  dealerId: string,
  vehicleId: string,
  odometer: number | null,
): Promise<string | null> {
  if (odometer === null) return null
  const rows = await db
    .select({ id: scheduleItems.id })
    .from(scheduleItems)
    .innerJoin(warrantyPlans, eq(warrantyPlans.id, scheduleItems.planId))
    .where(
      and(
        eq(warrantyPlans.dealerId, dealerId),
        eq(warrantyPlans.vehicleId, vehicleId),
        eq(warrantyPlans.status, 'active'),
        sql`${scheduleItems.dueMileage} is not null and ${scheduleItems.dueMileage} <= ${odometer}`,
        sql`not exists (
          select 1 from service_order o
          where o.schedule_item_id = ${scheduleItems.id} and o.status = 'completed'
        )`,
      ),
    )
    .orderBy(scheduleItems.dueMileage)
    .limit(50)
  return rows.at(-1)?.id ?? null
}

aiRoutes.post(
  '/drafts/:id/approve',
  requirePerm('draft:review'),
  validate('json', approveDraftInput),
  async (c) => {
    const a = c.get('auth')
    const draft = (
      await db
        .select()
        .from(aiDrafts)
        .where(and(eq(aiDrafts.dealerId, a.dealerId), eq(aiDrafts.id, c.req.param('id'))))
        .limit(1)
    ).at(0)
    if (!draft) throw new ApiError(404, 'not_found')
    if (draft.status !== 'pending') {
      throw new ApiError(409, 'draft_not_pending', 'This draft was already reviewed')
    }

    const job = (await db.select().from(aiJobs).where(eq(aiJobs.id, draft.jobId)).limit(1)).at(0)

    if (draft.type === 'service_record') {
      const parsed = serviceRecordDraft.parse(c.req.valid('json').payload) as ServiceRecordDraft
      const contextVehicleId =
        typeof job?.context?.vehicleId === 'string' ? job.context.vehicleId : null
      const vehicleId = parsed.vehicleMatch.vehicleId ?? contextVehicleId
      if (!vehicleId) {
        throw new ApiError(
          422,
          'no_vehicle_matched',
          'Assign a vehicle to this draft before approving',
        )
      }
      const odometer = parsed.odometer.value
      const scheduleItemId =
        parsed.vehicleMatch.vehicleId !== null
          ? await findScheduleToFulfill(a.dealerId, vehicleId, odometer)
          : null
      const serviceDate = parsed.serviceDate.value ?? todayIso()
      const number = await nextOrderNumber(a.dealerId)

      const order = await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(serviceOrders)
          .values({
            dealerId: a.dealerId,
            vehicleId,
            scheduleItemId,
            number,
            status: 'completed',
            openedAt: serviceDate,
            completedAt: serviceDate,
            odometer,
            notes: `Created from AI draft (${parsed.docClass}) — ${parsed.workshop.value ?? 'workshop unknown'}`,
            createdBy: a.userId,
          })
          .returning()
        const created = inserted.at(0)
        if (!created) throw new Error('Failed to insert order')
        if (parsed.operations.length > 0) {
          await tx.insert(serviceOrderItems).values(
            parsed.operations.map((op) => ({
              orderId: created.id,
              name: op.name.value,
              category: op.category ?? 'other',
              partNumber: op.partNumber,
              quantity: op.quantity ?? 1,
              done: true,
              notes: null,
            })),
          )
        }
        await tx
          .update(documents)
          .set({ orderId: created.id, updatedAt: new Date() })
          .where(eq(documents.id, parsed.documentId))
        return created
      })

      await db
        .update(aiDrafts)
        .set({
          status: 'approved',
          approvedAs: parsed,
          approvedBy: a.userId,
          updatedAt: new Date(),
        })
        .where(eq(aiDrafts.id, draft.id))
      return c.json({ ok: true, orderId: order.id, orderNumber: number })
    }

    // warranty_plan
    const parsed = warrantyPlanDraft.parse(c.req.valid('json').payload) as WarrantyPlanDraft
    const vehicleId = typeof job?.context?.vehicleId === 'string' ? job.context.vehicleId : null
    if (!vehicleId) {
      throw new ApiError(422, 'no_vehicle_matched', 'No vehicle context for this plan draft')
    }
    const startDate = parsed.period.startDate.value ?? todayIso()
    const plan = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(warrantyPlans)
        .values({
          dealerId: a.dealerId,
          vehicleId,
          name: parsed.name.value,
          type: parsed.type,
          startDate,
          endDate: parsed.period.endDate.value,
          startMileage: parsed.mileage.start,
          mileageLimit: parsed.mileage.limit,
          deductibleCents: parsed.deductibleCents.value,
          notes: 'Created from AI plan draft',
        })
        .returning()
      const created = inserted.at(0)
      if (!created) throw new Error('Failed to insert plan')
      if (parsed.coveredItems.length > 0) {
        await tx.insert(coveredItems).values(
          parsed.coveredItems.map((ci) => ({
            planId: created.id,
            name: ci.name,
            category: ci.category,
            notes: null,
          })),
        )
      }
      if (parsed.schedule.length > 0) {
        await insertSchedule(
          tx,
          created.id,
          parsed.schedule.map((slot) => ({
            title: slot.title.value,
            description: slot.description,
            dueMileage: slot.dueMileage.value,
            dueMonths: slot.dueMonths.value,
            operations: slot.operations,
          })),
          startDate,
        )
      }
      return created
    })

    await db
      .update(aiDrafts)
      .set({ status: 'approved', approvedAs: parsed, approvedBy: a.userId, updatedAt: new Date() })
      .where(eq(aiDrafts.id, draft.id))
    return c.json({ ok: true, planId: plan.id })
  },
)

aiRoutes.post('/drafts/:id/reject', requirePerm('draft:review'), async (c) => {
  const a = c.get('auth')
  const updated = await db
    .update(aiDrafts)
    .set({ status: 'rejected', approvedBy: a.userId, updatedAt: new Date() })
    .where(and(eq(aiDrafts.dealerId, a.dealerId), eq(aiDrafts.id, c.req.param('id'))))
    .returning({ id: aiDrafts.id })
  if (!updated.at(0)) throw new ApiError(404, 'not_found')
  return c.json({ ok: true })
})

aiRoutes.get('/usage', requirePerm('dealer:usage:read'), async (c) => {
  const { dealerId } = c.get('auth')
  const usage = await monthUsage(dealerId)
  return c.json({ usage })
})
