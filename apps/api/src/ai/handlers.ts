import { and, eq, inArray } from 'drizzle-orm'
import { db } from '../db/client.ts'
import { aiDrafts, aiJobs, documents, vehicles } from '../db/schema.ts'
import { readDocument } from '../lib/storage.ts'
import { todayIso } from '../modules/plan-view.ts'
import { getGateway } from './gateway.ts'
import { registerJobHandler } from './queue.ts'
import { logAiCall } from './usage.ts'

interface JobPayload {
  id: string
  dealerId: string
  userId: string
  documentIds: string[]
  context: Record<string, unknown> | null
}

async function loadFiles(dealerId: string, documentIds: string[]) {
  const docs = await db
    .select()
    .from(documents)
    .where(and(eq(documents.dealerId, dealerId), inArray(documents.id, documentIds)))
  if (docs.length === 0) throw new Error('Documents not found for this dealer')
  const files = []
  for (const doc of docs) {
    files.push({ bytes: await readDocument(doc.storagePath), mediaType: doc.mimeType })
  }
  return { docs, files }
}

/**
 * Match the extracted vehicle: VIN first, then plate, then the vehicle the
 * document was uploaded from. Sets strategy + vehicleId on the draft.
 */
async function matchVehicle(
  dealerId: string,
  draft: {
    vin: { value: string | null }
    plate: { value: string | null }
    vehicleMatch: { strategy: 'vin' | 'plate' | 'upload_context'; vehicleId: string | null }
  },
  fallbackVehicleId: string | null,
): Promise<void> {
  const vin = draft.vin.value
  const plate = draft.plate.value
  const setMatch = (
    strategy: 'vin' | 'plate' | 'upload_context',
    vehicleId: string | null,
  ): void => {
    draft.vehicleMatch = { strategy, vehicleId }
  }

  if (vin) {
    const byVin = (
      await db
        .select({ id: vehicles.id })
        .from(vehicles)
        .where(and(eq(vehicles.dealerId, dealerId), eq(vehicles.vin, vin)))
        .limit(1)
    ).at(0)
    if (byVin) {
      setMatch('vin', byVin.id)
      return
    }
  }
  if (plate) {
    const byPlate = (
      await db
        .select({ id: vehicles.id })
        .from(vehicles)
        .where(and(eq(vehicles.dealerId, dealerId), eq(vehicles.plate, plate)))
        .limit(1)
    ).at(0)
    if (byPlate) {
      setMatch('plate', byPlate.id)
      return
    }
  }
  setMatch('upload_context', fallbackVehicleId)
}

registerJobHandler('extract_service_record', async (job: JobPayload) => {
  const { docs, files } = await loadFiles(job.dealerId, job.documentIds)
  const gateway = getGateway()
  const result = await gateway.extractServiceRecord({ files, today: todayIso() })
  const doc = docs.at(0)
  if (!doc) throw new Error('Document not found for service extraction')
  // The AI fills only document fields; system fields are injected here.
  const draft = {
    ...result.draft,
    documentId: doc.id,
    vehicleMatch: { strategy: 'upload_context' as const, vehicleId: null as string | null },
  }
  await matchVehicle(job.dealerId, draft, doc.vehicleId ?? null)

  const warnings = [
    ...draft.warnings,
    ...(draft.vehicleMatch.vehicleId ? [] : ['No vehicle matched — assign one before approving.']),
  ]
  const inserted = await db
    .insert(aiDrafts)
    .values({
      dealerId: job.dealerId,
      jobId: job.id,
      type: 'service_record',
      payload: draft,
      warnings,
    })
    .returning({ id: aiDrafts.id })
  const draftId = inserted.at(0)?.id
  if (!draftId) throw new Error('Failed to insert draft')

  await db.update(aiJobs).set({ draftId, updatedAt: new Date() }).where(eq(aiJobs.id, job.id))
  await db
    .update(documents)
    .set({ aiState: 'read', updatedAt: new Date() })
    .where(inArray(documents.id, job.documentIds))
  await logAiCall({
    dealerId: job.dealerId,
    userId: job.userId,
    purpose: 'extract',
    usage: result.usage,
    ok: true,
  })
})

registerJobHandler('build_plan', async (job: JobPayload) => {
  const { files } = await loadFiles(job.dealerId, job.documentIds)
  const startDate = typeof job.context?.startDate === 'string' ? job.context.startDate : todayIso()
  const startMileage = typeof job.context?.startMileage === 'number' ? job.context.startMileage : 0
  const gateway = getGateway()
  const result = await gateway.buildPlan({ files, startDate, startMileage, today: todayIso() })
  const draft = { ...result.draft, documentIds: job.documentIds }

  const inserted = await db
    .insert(aiDrafts)
    .values({
      dealerId: job.dealerId,
      jobId: job.id,
      type: 'warranty_plan',
      payload: draft,
      warnings: draft.warnings,
    })
    .returning({ id: aiDrafts.id })
  const draftId = inserted.at(0)?.id
  if (!draftId) throw new Error('Failed to insert draft')

  await db.update(aiJobs).set({ draftId, updatedAt: new Date() }).where(eq(aiJobs.id, job.id))
  await logAiCall({
    dealerId: job.dealerId,
    userId: job.userId,
    purpose: 'plan',
    usage: result.usage,
    ok: true,
  })
})
