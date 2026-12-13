import { documentMetaInput, UPLOAD_MAX_BYTES } from '@coverlog/shared'
import { and, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { enqueueDocumentExtraction, runJob } from '../ai/queue.ts'
import { type AppEnv, auth, requirePerm } from '../auth/middleware.ts'
import { db } from '../db/client.ts'
import { documents, vehicles } from '../db/schema.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'
import { deleteDocument, detectMime, readDocument, saveDocument } from '../lib/storage.ts'

export const documentRoutes = new Hono<AppEnv>()

documentRoutes.use('*', auth)

const listQuery = z.object({
  vehicleId: z.uuid().optional(),
  orderId: z.uuid().optional(),
  planId: z.uuid().optional(),
  type: z
    .enum([
      'warranty_contract',
      'service_order',
      'invoice',
      'inspection_report',
      'photo',
      'receipt',
      'other',
    ])
    .optional(),
})

documentRoutes.get('/', validate('query', listQuery), async (c) => {
  const { dealerId } = c.get('auth')
  const q = c.req.valid('query')
  const filters = [eq(documents.dealerId, dealerId)]
  if (q.vehicleId) filters.push(eq(documents.vehicleId, q.vehicleId))
  if (q.orderId) filters.push(eq(documents.orderId, q.orderId))
  if (q.planId) filters.push(eq(documents.planId, q.planId))
  if (q.type) filters.push(eq(documents.type, q.type))

  const rows = await db
    .select()
    .from(documents)
    .where(and(...filters))
    .orderBy(desc(documents.createdAt))
    .limit(500)
  return c.json({
    documents: rows.map((d) => ({
      id: d.id,
      vehicleId: d.vehicleId,
      orderId: d.orderId,
      planId: d.planId,
      type: d.type,
      fileName: d.fileName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      aiState: d.aiState,
      createdAt: d.createdAt,
    })),
  })
})

async function ownedVehicle(dealerId: string, vehicleId: string): Promise<void> {
  const row = (
    await db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(and(eq(vehicles.dealerId, dealerId), eq(vehicles.id, vehicleId)))
      .limit(1)
  ).at(0)
  if (!row) throw new ApiError(404, 'not_found', 'Vehicle not found')
}

documentRoutes.post('/', requirePerm('document:upload'), async (c) => {
  const a = c.get('auth')
  const body = await c.req.parseBody()

  const file = body.file
  if (!(file instanceof File)) {
    throw new ApiError(422, 'validation', 'Missing file')
  }
  const meta = documentMetaInput.parse({
    vehicleId: String(body.vehicleId ?? ''),
    type: String(body.type ?? ''),
    orderId: body.orderId ? String(body.orderId) : null,
    planId: body.planId ? String(body.planId) : null,
  })
  await ownedVehicle(a.dealerId, meta.vehicleId)

  const buffer = Buffer.from(await file.arrayBuffer())
  if (buffer.byteLength > UPLOAD_MAX_BYTES) {
    throw new ApiError(413, 'file_too_large', 'File is larger than 15 MB')
  }
  const sniffed = detectMime(buffer)
  if (!sniffed) {
    throw new ApiError(415, 'file_type', 'File type not supported (PDF, JPEG, PNG, WebP)')
  }

  const { storagePath, checksum } = await saveDocument(buffer)
  const inserted = await db
    .insert(documents)
    .values({
      dealerId: a.dealerId,
      vehicleId: meta.vehicleId,
      orderId: meta.orderId,
      planId: meta.planId,
      type: meta.type,
      fileName: file.name || 'document',
      mimeType: sniffed,
      sizeBytes: buffer.byteLength,
      storagePath,
      checksum,
      uploadedBy: a.userId,
    })
    .returning()
  const doc = inserted.at(0)
  if (!doc) throw new Error('Failed to insert document')

  let jobId: string | null = null
  if (String(body.readWithAi ?? '') === 'true') {
    if (!a.aiEnabled)
      throw new ApiError(403, 'ai_disabled', 'AI is not enabled for this dealership')
    const queued = await enqueueDocumentExtraction(a, [doc.id])
    jobId = queued.jobId
    await runJob(jobId)
  }

  return c.json({ document: { id: doc.id }, aiJobId: jobId }, 201 as 200)
})

documentRoutes.get('/:id/download', async (c) => {
  const { dealerId } = c.get('auth')
  const doc = (
    await db
      .select()
      .from(documents)
      .where(and(eq(documents.dealerId, dealerId), eq(documents.id, c.req.param('id'))))
      .limit(1)
  ).at(0)
  if (!doc) throw new ApiError(404, 'not_found')

  const buffer = await readDocument(doc.storagePath)
  // A plain Response streams binary reliably on the Node adapter.
  return new Response(new Uint8Array(buffer), {
    headers: {
      'content-type': doc.mimeType,
      'content-length': String(buffer.byteLength),
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    },
  })
})

documentRoutes.delete('/:id', requirePerm('document:delete'), async (c) => {
  const { dealerId } = c.get('auth')
  const doc = (
    await db
      .select()
      .from(documents)
      .where(and(eq(documents.dealerId, dealerId), eq(documents.id, c.req.param('id'))))
      .limit(1)
  ).at(0)
  if (!doc) throw new ApiError(404, 'not_found')

  await deleteDocument(doc.storagePath)
  await db.delete(documents).where(eq(documents.id, doc.id))
  return c.json({ ok: true })
})
