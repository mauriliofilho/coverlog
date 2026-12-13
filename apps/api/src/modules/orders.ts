import {
  completeOrderInput,
  ORDER_STATUSES,
  orderInput,
  orderItemUpdateInput,
  orderUpdateInput,
} from '@coverlog/shared'
import { and, desc, eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { type AppEnv, auth, requirePerm } from '../auth/middleware.ts'
import { db } from '../db/client.ts'
import {
  documents,
  scheduleItems,
  scheduleOperations,
  serviceOrderItems,
  serviceOrders,
  vehicles,
  warrantyPlans,
} from '../db/schema.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'
import { nextOrderNumber } from '../lib/order-number.ts'
import { todayIso } from './plan-view.ts'

export const orderRoutes = new Hono<AppEnv>()

orderRoutes.use('*', auth)

const listQuery = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  vehicleId: z.uuid().optional(),
})

orderRoutes.get('/', validate('query', listQuery), async (c) => {
  const { dealerId } = c.get('auth')
  const { status, vehicleId } = c.req.valid('query')

  const filters = [eq(serviceOrders.dealerId, dealerId)]
  if (status) filters.push(eq(serviceOrders.status, status))
  if (vehicleId) filters.push(eq(serviceOrders.vehicleId, vehicleId))

  const rows = await db
    .select({
      order: serviceOrders,
      plate: vehicles.plate,
      make: vehicles.make,
      model: vehicles.model,
    })
    .from(serviceOrders)
    .innerJoin(vehicles, eq(vehicles.id, serviceOrders.vehicleId))
    .where(and(...filters))
    .orderBy(desc(serviceOrders.createdAt))
    .limit(200)

  const docCounts = await db
    .select({ orderId: documents.orderId, id: documents.id })
    .from(documents)
    .where(eq(documents.dealerId, dealerId))
  const countByOrder = new Map<string, number>()
  for (const doc of docCounts) {
    if (doc.orderId) countByOrder.set(doc.orderId, (countByOrder.get(doc.orderId) ?? 0) + 1)
  }

  return c.json({
    orders: rows.map((r) => ({
      ...r.order,
      plate: r.plate,
      make: r.make,
      model: r.model,
      documentsCount: countByOrder.get(r.order.id) ?? 0,
      proofMissing: r.order.status === 'completed' && (countByOrder.get(r.order.id) ?? 0) === 0,
    })),
  })
})

orderRoutes.post('/', requirePerm('order:write'), validate('json', orderInput), async (c) => {
  const { dealerId, userId } = c.get('auth')
  const body = c.req.valid('json')

  const vehicle = (
    await db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(and(eq(vehicles.dealerId, dealerId), eq(vehicles.id, body.vehicleId)))
      .limit(1)
  ).at(0)
  if (!vehicle) throw new ApiError(404, 'not_found', 'Vehicle not found')

  const number = await nextOrderNumber(dealerId)
  const created = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(serviceOrders)
      .values({
        dealerId,
        vehicleId: body.vehicleId,
        planId: body.planId,
        scheduleItemId: body.scheduleItemId,
        number,
        openedAt: body.openedAt,
        odometer: body.odometer,
        notes: body.notes,
        createdBy: userId,
      })
      .returning()
    const order = inserted.at(0)
    if (!order) throw new Error('Failed to insert order')
    if (body.items.length > 0) {
      await tx.insert(serviceOrderItems).values(
        body.items.map((item) => ({
          orderId: order.id,
          name: item.name,
          category: item.category,
          partNumber: item.partNumber,
          quantity: item.quantity,
          done: item.done,
          notes: item.notes,
        })),
      )
    }
    return order
  })
  return c.json({ order: created }, 201 as 200)
})

const fromScheduleInput = z.object({ scheduleItemId: z.string().uuid() })

/** Create an order pre-filled from a maintenance schedule slot. */
orderRoutes.post(
  '/from-schedule',
  requirePerm('order:write'),
  validate('json', fromScheduleInput),
  async (c) => {
    const { dealerId, userId } = c.get('auth')
    const { scheduleItemId } = c.req.valid('json')

    const item = (
      await db
        .select({
          item: scheduleItems,
          planId: warrantyPlans.id,
          vehicleId: warrantyPlans.vehicleId,
        })
        .from(scheduleItems)
        .innerJoin(warrantyPlans, eq(warrantyPlans.id, scheduleItems.planId))
        .where(and(eq(warrantyPlans.dealerId, dealerId), eq(scheduleItems.id, scheduleItemId)))
        .limit(1)
    ).at(0)
    if (!item) throw new ApiError(404, 'not_found', 'Schedule item not found')

    const ops = await db
      .select()
      .from(scheduleOperations)
      .where(eq(scheduleOperations.scheduleItemId, scheduleItemId))

    const number = await nextOrderNumber(dealerId)
    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(serviceOrders)
        .values({
          dealerId,
          vehicleId: item.vehicleId,
          planId: item.planId,
          scheduleItemId,
          number,
          openedAt: todayIso(),
          createdBy: userId,
        })
        .returning()
      const order = inserted.at(0)
      if (!order) throw new Error('Failed to insert order')
      if (ops.length > 0) {
        await tx.insert(serviceOrderItems).values(
          ops.map((op) => ({
            orderId: order.id,
            name: op.name,
            category: op.category,
            partNumber: op.partNumber,
            quantity: op.quantity,
            done: false,
            notes: op.notes,
          })),
        )
      }
      return order
    })
    return c.json({ order: created }, 201 as 200)
  },
)

orderRoutes.get('/:id', async (c) => {
  const { dealerId } = c.get('auth')
  const id = c.req.param('id')

  const order = (
    await db
      .select({
        order: serviceOrders,
        plate: vehicles.plate,
        make: vehicles.make,
        model: vehicles.model,
        customerName: sql<string | null>`(
          select c.name from customer c
          where c.id = ${vehicles.customerId}
        )`,
      })
      .from(serviceOrders)
      .innerJoin(vehicles, eq(vehicles.id, serviceOrders.vehicleId))
      .where(and(eq(serviceOrders.dealerId, dealerId), eq(serviceOrders.id, id)))
      .limit(1)
  ).at(0)
  if (!order) throw new ApiError(404, 'not_found')

  const items = await db.select().from(serviceOrderItems).where(eq(serviceOrderItems.orderId, id))
  const docs = await db
    .select()
    .from(documents)
    .where(eq(documents.orderId, id))
    .orderBy(desc(documents.createdAt))

  return c.json({
    order: {
      ...order.order,
      plate: order.plate,
      make: order.make,
      model: order.model,
      customerName: order.customerName,
      items,
      documents: docs.map((d) => ({
        id: d.id,
        fileName: d.fileName,
        mimeType: d.mimeType,
        type: d.type,
        aiState: d.aiState,
        createdAt: d.createdAt,
      })),
      proofMissing: order.order.status === 'completed' && docs.length === 0,
    },
  })
})

orderRoutes.patch(
  '/:id',
  requirePerm('order:write'),
  validate('json', orderUpdateInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const body = c.req.valid('json')
    const updated = await db
      .update(serviceOrders)
      .set({ ...body, updatedAt: new Date() })
      .where(and(eq(serviceOrders.dealerId, dealerId), eq(serviceOrders.id, c.req.param('id'))))
      .returning()
    if (!updated.at(0)) throw new ApiError(404, 'not_found')
    return c.json({ order: updated.at(0) })
  },
)

orderRoutes.patch(
  '/:id/items/:itemId',
  requirePerm('order:write'),
  validate('json', orderItemUpdateInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const itemId = c.req.param('itemId')

    const owned = (
      await db
        .select({ id: serviceOrderItems.id })
        .from(serviceOrderItems)
        .innerJoin(serviceOrders, eq(serviceOrders.id, serviceOrderItems.orderId))
        .where(and(eq(serviceOrders.dealerId, dealerId), eq(serviceOrderItems.id, itemId)))
        .limit(1)
    ).at(0)
    if (!owned) throw new ApiError(404, 'not_found')

    const body = c.req.valid('json')
    const updated = await db
      .update(serviceOrderItems)
      .set({ done: body.done, notes: body.notes ?? null })
      .where(eq(serviceOrderItems.id, itemId))
      .returning()
    return c.json({ item: updated.at(0) })
  },
)

orderRoutes.post(
  '/:id/complete',
  requirePerm('order:write'),
  validate('json', completeOrderInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const body = c.req.valid('json')
    const updated = await db
      .update(serviceOrders)
      .set({
        status: 'completed',
        completedAt: body.completedAt,
        odometer: body.odometer,
        updatedAt: new Date(),
      })
      .where(and(eq(serviceOrders.dealerId, dealerId), eq(serviceOrders.id, c.req.param('id'))))
      .returning()
    if (!updated.at(0)) throw new ApiError(404, 'not_found')
    return c.json({ order: updated.at(0) })
  },
)
