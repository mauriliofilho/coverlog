import { DEFAULT_AI_COST_CAP_USD, EST_COST_PER_MTOK } from '@coverlog/shared'
import { and, eq, gte, sql } from 'drizzle-orm'
import { db } from '../db/client.ts'
import { aiCallLogs } from '../db/schema.ts'
import { env } from '../env.ts'
import { ApiError } from '../http/errors.ts'
import type { Usage } from './gateway.ts'

/** Rough cost estimate in USD from token counts (per-1M rates). */
export function estimateCostUsd(usage: Pick<Usage, 'inputTokens' | 'outputTokens'>): number {
  return (
    (usage.inputTokens / 1_000_000) * EST_COST_PER_MTOK.input +
    (usage.outputTokens / 1_000_000) * EST_COST_PER_MTOK.output
  )
}

export async function logAiCall(input: {
  dealerId: string
  userId: string | null
  purpose: 'extract' | 'plan' | 'assistant'
  usage: Usage
  ok: boolean
  error?: string | null
}): Promise<void> {
  // Free OpenRouter models cost nothing; log provider + zero cost.
  const provider = input.usage.provider === 'openrouter' ? 'openrouter' : input.usage.provider
  await db.insert(aiCallLogs).values({
    dealerId: input.dealerId,
    userId: input.userId,
    purpose: input.purpose,
    provider,
    model: input.usage.model,
    inputTokens: input.usage.inputTokens,
    outputTokens: input.usage.outputTokens,
    costUsd: estimateCostUsd(input.usage).toFixed(4),
    latencyMs: input.usage.latencyMs,
    ok: input.ok,
    error: input.error ?? null,
  })
}

export interface MonthUsage {
  calls: number
  inputTokens: number
  outputTokens: number
  costCents: number
}

function monthStartIso(): Date {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
}

export async function monthUsage(dealerId: string): Promise<MonthUsage> {
  const rows = await db
    .select({
      calls: sql<number>`count(*)::int`,
      inputTokens: sql<number>`coalesce(sum(${aiCallLogs.inputTokens}), 0)::int`,
      outputTokens: sql<number>`coalesce(sum(${aiCallLogs.outputTokens}), 0)::int`,
      costCents: sql<number>`coalesce(round(sum(${aiCallLogs.costUsd}) * 100), 0)::int`,
    })
    .from(aiCallLogs)
    .where(and(eq(aiCallLogs.dealerId, dealerId), gte(aiCallLogs.createdAt, monthStartIso())))
  const row = rows.at(0)
  return row ?? { calls: 0, inputTokens: 0, outputTokens: 0, costCents: 0 }
}

/** Effective cap in cents: dealer setting wins, then env default (0 = no cap). */
function capCentsOf(dealerCapCents: number | null): number {
  if (dealerCapCents !== null) return dealerCapCents
  return Math.round(env.AI_MONTHLY_COST_CAP_USD * 100)
}

/** Refuse AI calls once the estimated month cost reaches the dealer's cap. */
export async function assertWithinCap(
  dealerId: string,
  dealerCapCents: number | null,
): Promise<void> {
  const cap = capCentsOf(dealerCapCents)
  if (cap <= 0) return
  const usage = await monthUsage(dealerId)
  if (usage.costCents >= cap) {
    throw new ApiError(403, 'ai_cap_exceeded', 'The monthly AI cost cap was reached')
  }
}

export { DEFAULT_AI_COST_CAP_USD }
