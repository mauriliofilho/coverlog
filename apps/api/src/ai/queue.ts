import { eq, inArray } from 'drizzle-orm'
import type { AuthInfo } from '../auth/session.ts'
import { db } from '../db/client.ts'
import { aiJobs, documents } from '../db/schema.ts'

/**
 * AI task queue. Every AI action is a job (queued → running → succeeded/failed)
 * that ends in a reviewable draft. Handlers are registered by the AI module;
 * without one, jobs fail cleanly with 'ai_unavailable'.
 */

type JobHandler = (job: {
  id: string
  dealerId: string
  userId: string
  documentIds: string[]
  context: Record<string, unknown> | null
}) => Promise<void>

const handlers = new Map<string, JobHandler>()

export function registerJobHandler(type: string, handler: JobHandler): void {
  handlers.set(type, handler)
}

export class AiUnavailableError extends Error {
  constructor() {
    super('No AI handler registered for this job type')
  }
}

/** Queue document reading; flips document.aiState to 'queued'. */
export async function enqueueDocumentExtraction(
  auth: AuthInfo,
  documentIds: string[],
): Promise<{ jobId: string }> {
  const inserted = await db
    .insert(aiJobs)
    .values({
      dealerId: auth.dealerId,
      userId: auth.userId,
      type: 'extract_service_record',
      documentIds,
      status: 'queued',
    })
    .returning({ id: aiJobs.id })
  const jobId = inserted.at(0)?.id
  if (!jobId) throw new Error('Failed to insert job')
  await db
    .update(documents)
    .set({ aiState: 'queued', updatedAt: new Date() })
    .where(inArray(documents.id, documentIds))
  return { jobId }
}

/** Queue plan building from documents; context carries vehicle + start values. */
export async function enqueuePlanBuild(
  auth: AuthInfo,
  documentIds: string[],
  context: { vehicleId: string; startDate: string; startMileage: number },
): Promise<{ jobId: string }> {
  const inserted = await db
    .insert(aiJobs)
    .values({
      dealerId: auth.dealerId,
      userId: auth.userId,
      type: 'build_plan',
      documentIds,
      context,
      status: 'queued',
    })
    .returning({ id: aiJobs.id })
  const jobId = inserted.at(0)?.id
  if (!jobId) throw new Error('Failed to insert job')
  return { jobId }
}

/** Process one job end-to-end. Throws on handler errors (caller marks failed). */
export async function runJob(jobId: string): Promise<void> {
  const job = (await db.select().from(aiJobs).where(eq(aiJobs.id, jobId)).limit(1)).at(0)
  if (!job) return

  const handler = handlers.get(job.type)
  await db
    .update(aiJobs)
    .set({ status: 'running', startedAt: new Date(), updatedAt: new Date() })
    .where(eq(aiJobs.id, jobId))

  if (!handler) {
    await failJob(jobId, new AiUnavailableError())
    return
  }
  try {
    await handler({
      id: job.id,
      dealerId: job.dealerId,
      userId: job.userId,
      documentIds: job.documentIds,
      context: job.context ?? null,
    })
    await db
      .update(aiJobs)
      .set({ status: 'succeeded', finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(aiJobs.id, jobId))
  } catch (error) {
    await failJob(jobId, error)
  }
}

export async function failJob(jobId: string, error: unknown): Promise<void> {
  const message = error instanceof Error ? error.message : String(error)
  await db
    .update(aiJobs)
    .set({ status: 'failed', error: message, finishedAt: new Date(), updatedAt: new Date() })
    .where(eq(aiJobs.id, jobId))
  const job = (
    await db
      .select({ documentIds: aiJobs.documentIds, type: aiJobs.type })
      .from(aiJobs)
      .where(eq(aiJobs.id, jobId))
      .limit(1)
  ).at(0)
  if (job?.type === 'extract_service_record' && job.documentIds.length > 0) {
    await db
      .update(documents)
      .set({ aiState: 'failed', updatedAt: new Date() })
      .where(inArray(documents.id, job.documentIds))
  }
}
