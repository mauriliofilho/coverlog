import { createThreadInput, type DashboardItem, sendMessageInput } from '@coverlog/shared'
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from 'ai'
import { and, asc, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { getModel, modelId } from '../ai/provider.ts'
import { logAiCall } from '../ai/usage.ts'
import { type AppEnv, auth, requirePerm } from '../auth/middleware.ts'
import { db } from '../db/client.ts'
import {
  assistantMessages,
  assistantThreads,
  serviceOrders,
  vehicles,
  warrantyPlans,
} from '../db/schema.ts'
import { env } from '../env.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'
import { buildPlanView, todayIso } from './plan-view.ts'

export const assistantRoutes = new Hono<AppEnv>()

assistantRoutes.use('*', auth)

assistantRoutes.post(
  '/threads',
  requirePerm('assistant:use'),
  validate('json', createThreadInput),
  async (c) => {
    const a = c.get('auth')
    const body = c.req.valid('json')
    const inserted = await db
      .insert(assistantThreads)
      .values({
        dealerId: a.dealerId,
        userId: a.userId,
        title: body.title ?? null,
        contextVehicleId: body.contextVehicleId,
        contextOrderId: body.contextOrderId,
      })
      .returning()
    return c.json({ thread: inserted.at(0) }, 201 as 200)
  },
)

assistantRoutes.get('/threads', requirePerm('assistant:use'), async (c) => {
  const { dealerId, userId } = c.get('auth')
  const rows = await db
    .select()
    .from(assistantThreads)
    .where(and(eq(assistantThreads.dealerId, dealerId), eq(assistantThreads.userId, userId)))
    .orderBy(desc(assistantThreads.updatedAt))
    .limit(50)
  return c.json({ threads: rows })
})

async function ownedThread(dealerId: string, userId: string, threadId: string) {
  const thread = (
    await db
      .select()
      .from(assistantThreads)
      .where(
        and(
          eq(assistantThreads.dealerId, dealerId),
          eq(assistantThreads.userId, userId),
          eq(assistantThreads.id, threadId),
        ),
      )
      .limit(1)
  ).at(0)
  if (!thread) throw new ApiError(404, 'not_found')
  return thread
}

assistantRoutes.get('/threads/:id/messages', requirePerm('assistant:use'), async (c) => {
  const { dealerId, userId } = c.get('auth')
  const thread = await ownedThread(dealerId, userId, c.req.param('id'))
  const messages = await db
    .select()
    .from(assistantMessages)
    .where(eq(assistantMessages.threadId, thread.id))
    .orderBy(asc(assistantMessages.createdAt))
    .limit(200)
  return c.json({ messages })
})

assistantRoutes.delete('/threads/:id', requirePerm('assistant:use'), async (c) => {
  const { dealerId, userId } = c.get('auth')
  await ownedThread(dealerId, userId, c.req.param('id'))
  await db.delete(assistantThreads).where(eq(assistantThreads.id, c.req.param('id')))
  return c.json({ ok: true })
})

/**
 * Grounding context: a compact, personal-data-free summary of the caller's
 * dealer. Only what the assistant may quote: vehicles, cover status, orders.
 */
async function dealerContext(
  dealerId: string,
  units: string,
  contextVehicleId: string | null,
): Promise<string> {
  const today = todayIso()
  const plans = await db
    .select()
    .from(warrantyPlans)
    .where(and(eq(warrantyPlans.dealerId, dealerId), eq(warrantyPlans.status, 'active')))
    .limit(100)
  const vehicleRows = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.dealerId, dealerId))
    .limit(100)
  const vehicleById = new Map(vehicleRows.map((v) => [v.id, v]))
  const completed = await db
    .select({ scheduleItemId: serviceOrders.scheduleItemId })
    .from(serviceOrders)
    .where(and(eq(serviceOrders.dealerId, dealerId), eq(serviceOrders.status, 'completed')))
  const completedIds = new Set(
    completed.flatMap((row) => (row.scheduleItemId ? [row.scheduleItemId] : [])),
  )

  const lines: string[] = [
    `Dealer data snapshot (today ${today}, units ${units}). Customer names, phones, addresses and tax IDs are NOT included.`,
    'VEHICLES AND COVER:',
  ]
  const dueItems: DashboardItem[] = []
  for (const plan of plans) {
    const vehicle = vehicleById.get(plan.vehicleId)
    if (!vehicle) continue
    if (contextVehicleId && plan.vehicleId !== contextVehicleId) continue
    const view = await buildPlanView(plan, {
      today,
      units: units as 'km' | 'mi',
      currentMileage: vehicle.currentMileage,
      completedScheduleItemIds: completedIds,
    })
    lines.push(
      `- ${vehicle.plate ?? 'no plate'} ${vehicle.make} ${vehicle.model} ${vehicle.year}, ${vehicle.currentMileage} ${units}: plan "${plan.name}" (${view.health})`,
    )
    for (const slot of view.schedule) {
      if (slot.status === 'overdue' || slot.status === 'due_soon') {
        dueItems.push({
          vehicleId: vehicle.id,
          planId: plan.id,
          planName: plan.name,
          plate: vehicle.plate,
          make: vehicle.make,
          model: vehicle.model,
          customerName: null,
          title: slot.title,
          dueDate: slot.dueDate,
          dueMileage: slot.dueMileage,
          status: slot.status,
        })
      }
    }
  }
  if (dueItems.length > 0) {
    lines.push('DUE / OVERDUE SERVICES:')
    for (const item of dueItems.slice(0, 20)) {
      lines.push(
        `- ${item.plate ?? item.vehicleId}: ${item.title} (${item.status}${item.dueDate ? `, due ${item.dueDate}` : ''}${item.dueMileage ? `, at ${item.dueMileage} ${units}` : ''})`,
      )
    }
  }
  const orders = await db
    .select({ order: serviceOrders, plate: vehicles.plate })
    .from(serviceOrders)
    .innerJoin(vehicles, eq(vehicles.id, serviceOrders.vehicleId))
    .where(eq(serviceOrders.dealerId, dealerId))
    .orderBy(desc(serviceOrders.createdAt))
    .limit(10)
  lines.push('RECENT SERVICE ORDERS:')
  for (const row of orders) {
    lines.push(
      `- ${row.order.number}: ${row.plate ?? ''} ${row.order.status} (opened ${row.order.openedAt})`,
    )
  }
  return lines.join('\n')
}

function assistantSystem(context: string): string {
  return `You are CoverLog's dealership assistant. Answer ONLY from the data snapshot below; if the answer is not there, say you don't know. Never invent vehicles, services or documents. Never give legal advice about warranty law — point to the plan's own terms instead. Reply in the language of the user's last message (English or Portuguese). When asked to draft a customer message (due service, overdue service, plan expiring), produce the message ready to copy, prefixed with a single line "DRAFT MESSAGE:".

DATA:
${context}`
}

const MOCK_EN = `Based on your dealership's data: 4 vehicles are under cover right now. 1 service is overdue (Volkswagen Nivus, ABC1D23 — the 35,000 km slot, vehicle is at 38,500 km) and 1 is due within 30 days (Hyundai Creta, MNO5H67 — 28,000 km slot). 2 completed services are missing proof documents.

DRAFT MESSAGE:
Hello! Your vehicle's next scheduled service is due. Please contact us to book a visit — keeping the schedule protects your warranty coverage.`

const MOCK_PT = `Com base nos dados da sua concessionária: 4 veículos estão com cobertura ativa. 1 serviço está atrasado (Volkswagen Nivus, ABC1D23 — revisão de 35.000 km, veículo com 38.500 km) e 1 vence em 30 dias (Hyundai Creta, MNO5H67 — revisão de 28.000 km). 2 serviços concluídos estão sem comprovante.

DRAFT MESSAGE:
Olá! A próxima revisão programada do seu veículo está vencendo. Entre em contato para agendar — manter o cronograma em dia protege a garantia do seu veículo.`

assistantRoutes.post(
  '/threads/:id/messages',
  requirePerm('assistant:use'),
  validate('json', sendMessageInput),
  async (c) => {
    const a = c.get('auth')
    const thread = await ownedThread(a.dealerId, a.userId, c.req.param('id'))
    const { messages: uiMessages } = c.req.valid('json')
    const messages = uiMessages as unknown as UIMessage[]
    const last = messages.at(-1)
    if (!last) throw new ApiError(422, 'validation', 'Empty message list')

    await db.insert(assistantMessages).values({
      threadId: thread.id,
      role: 'user',
      parts: last.parts as unknown[],
    })

    const context = await dealerContext(a.dealerId, a.units, thread.contextVehicleId)

    if (env.AI_PROVIDER === 'mock') {
      const isPt =
        /[\u00C0-\u00FF]|ol\u00E1|servi\u00E7o|ve\u00EDculo|revis\u00E3o|em portugu\u00EAs/i.test(
          JSON.stringify(last.parts),
        )
      const text = isPt ? MOCK_PT : MOCK_EN
      await db.insert(assistantMessages).values({
        threadId: thread.id,
        role: 'assistant',
        parts: [{ type: 'text', text }],
      })
      await logAiCall({
        dealerId: a.dealerId,
        userId: a.userId,
        purpose: 'assistant',
        usage: {
          provider: 'mock',
          model: 'mock-1',
          inputTokens: 900,
          outputTokens: 300,
          latencyMs: 200,
        },
        ok: true,
      })
      const stream = createUIMessageStream({
        execute: async ({ writer }) => {
          writer.write({ type: 'text-start', id: 't1' } as never)
          writer.write({ type: 'text-delta', id: 't1', delta: text } as never)
          writer.write({ type: 'text-end', id: 't1' } as never)
        },
        onError: (error) => String(error),
      })
      return createUIMessageStreamResponse({ stream })
    }

    const result = streamText({
      model: getModel(),
      system: assistantSystem(context),
      messages: await convertToModelMessages(messages),
      onFinish: async ({ text, usage }) => {
        await db.insert(assistantMessages).values({
          threadId: thread.id,
          role: 'assistant',
          parts: [{ type: 'text', text }],
        })
        await logAiCall({
          dealerId: a.dealerId,
          userId: a.userId,
          purpose: 'assistant',
          usage: {
            provider: 'anthropic',
            model: modelId(),
            inputTokens: usage.inputTokens ?? 0,
            outputTokens: usage.outputTokens ?? 0,
            latencyMs: 0,
          },
          ok: true,
        })
      },
    })
    return createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) })
  },
)
