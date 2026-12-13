import { vehicleInput, vehicleUpdateInput } from '@coverlog/shared'
import { and, desc, eq, ilike, inArray, or } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { type AppEnv, auth, requirePerm } from '../auth/middleware.ts'
import { db } from '../db/client.ts'
import {
  customers,
  documents,
  serviceOrderItems,
  serviceOrders,
  vehicles,
  warrantyPlans,
} from '../db/schema.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'
import { buildPlanView, todayIso } from './plan-view.ts'

export const vehicleRoutes = new Hono<AppEnv>()

vehicleRoutes.use('*', auth)

const listQuery = z.object({ q: z.string().optional() })

vehicleRoutes.get('/', validate('query', listQuery), async (c) => {
  const { dealerId } = c.get('auth')
  const { q } = c.req.valid('query')
  const where = q
    ? and(
        eq(vehicles.dealerId, dealerId),
        or(
          ilike(vehicles.plate, `%${q}%`),
          ilike(vehicles.vin, `%${q}%`),
          ilike(vehicles.make, `%${q}%`),
          ilike(vehicles.model, `%${q}%`),
        ),
      )
    : eq(vehicles.dealerId, dealerId)
  const rows = await db
    .select({
      vehicle: vehicles,
      customerName: customers.name,
    })
    .from(vehicles)
    .leftJoin(customers, eq(customers.id, vehicles.customerId))
    .where(where)
    .orderBy(desc(vehicles.createdAt))
    .limit(200)
  return c.json({
    vehicles: rows.map((r) => ({ ...r.vehicle, customerName: r.customerName })),
  })
})

vehicleRoutes.post('/', requirePerm('vehicle:write'), validate('json', vehicleInput), async (c) => {
  const { dealerId } = c.get('auth')
  const body = c.req.valid('json')

  if (body.plate || body.vin) {
    const clash = await db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(
        and(
          eq(vehicles.dealerId, dealerId),
          body.plate ? or(eq(vehicles.plate, body.plate)) : undefined,
          body.vin ? or(eq(vehicles.vin, body.vin)) : undefined,
        ),
      )
      .limit(1)
    if (clash.at(0)) throw new ApiError(409, 'duplicate_vehicle', 'Plate or VIN already exists')
  }

  const inserted = await db
    .insert(vehicles)
    .values({
      dealerId,
      customerId: body.customerId,
      make: body.make,
      model: body.model,
      year: body.year,
      plate: body.plate,
      vin: body.vin,
      currentMileage: body.currentMileage,
    })
    .returning()
  return c.json({ vehicle: inserted.at(0) }, 201 as 200)
})

vehicleRoutes.get('/:id', async (c) => {
  const { dealerId, units } = c.get('auth')
  const id = c.req.param('id')

  const vehicle = (
    await db
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.dealerId, dealerId), eq(vehicles.id, id)))
      .limit(1)
  ).at(0)
  if (!vehicle) throw new ApiError(404, 'not_found')

  const customer = vehicle.customerId
    ? ((await db.select().from(customers).where(eq(customers.id, vehicle.customerId)).limit(1)).at(
        0,
      ) ?? null)
    : null

  const plans = await db
    .select()
    .from(warrantyPlans)
    .where(and(eq(warrantyPlans.dealerId, dealerId), eq(warrantyPlans.vehicleId, id)))
    .orderBy(desc(warrantyPlans.startDate))

  const completedLinks = await db
    .select({ scheduleItemId: serviceOrders.scheduleItemId })
    .from(serviceOrders)
    .where(
      and(
        eq(serviceOrders.dealerId, dealerId),
        eq(serviceOrders.vehicleId, id),
        eq(serviceOrders.status, 'completed'),
      ),
    )
  const completedScheduleItemIds = new Set(
    completedLinks.flatMap((row) => (row.scheduleItemId ? [row.scheduleItemId] : [])),
  )

  const today = todayIso()
  const planViews = []
  for (const plan of plans) {
    planViews.push(
      await buildPlanView(plan, {
        today,
        units,
        currentMileage: vehicle.currentMileage,
        completedScheduleItemIds,
      }),
    )
  }

  const orders = await db
    .select()
    .from(serviceOrders)
    .where(and(eq(serviceOrders.dealerId, dealerId), eq(serviceOrders.vehicleId, id)))
    .orderBy(desc(serviceOrders.openedAt))
    .limit(100)

  const orderIds = orders.map((o) => o.id)
  const items = orderIds.length
    ? await db.select().from(serviceOrderItems).where(inArray(serviceOrderItems.orderId, orderIds))
    : []
  const docs = await db
    .select()
    .from(documents)
    .where(and(eq(documents.dealerId, dealerId), eq(documents.vehicleId, id)))
    .orderBy(desc(documents.createdAt))

  const itemsByOrder = new Map<string, typeof items>()
  for (const item of items) {
    const list = itemsByOrder.get(item.orderId) ?? []
    list.push(item)
    itemsByOrder.set(item.orderId, list)
  }

  return c.json({
    vehicle,
    customer,
    plans: planViews,
    orders: orders.map((o) => ({
      ...o,
      items: itemsByOrder.get(o.id) ?? [],
      documents: docs.filter((d) => d.orderId === o.id).map((d) => d.id),
      proofMissing: o.status === 'completed' && !docs.some((d) => d.orderId === o.id),
    })),
    documents: docs.map((d) => ({
      id: d.id,
      type: d.type,
      fileName: d.fileName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      aiState: d.aiState,
      orderId: d.orderId,
      planId: d.planId,
      createdAt: d.createdAt,
    })),
  })
})

vehicleRoutes.patch(
  '/:id',
  requirePerm('vehicle:write'),
  validate('json', vehicleUpdateInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const body = c.req.valid('json')
    const updated = await db
      .update(vehicles)
      .set({ ...body, updatedAt: new Date() })
      .where(and(eq(vehicles.dealerId, dealerId), eq(vehicles.id, c.req.param('id'))))
      .returning()
    if (!updated.at(0)) throw new ApiError(404, 'not_found')
    return c.json({ vehicle: updated.at(0) })
  },
)

vehicleRoutes.delete('/:id', requirePerm('vehicle:write'), async (c) => {
  const { dealerId } = c.get('auth')
  const removed = await db
    .delete(vehicles)
    .where(and(eq(vehicles.dealerId, dealerId), eq(vehicles.id, c.req.param('id'))))
    .returning({ id: vehicles.id })
  if (!removed.at(0)) throw new ApiError(404, 'not_found')
  return c.json({ ok: true })
})
