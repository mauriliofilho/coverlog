import { planFromTemplateInput, planInput, planUpdateInput } from '@coverlog/shared'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { Hono } from 'hono'
import { type AppEnv, auth, requirePerm } from '../auth/middleware.ts'
import { db } from '../db/client.ts'
import {
  coveredItems,
  scheduleItems,
  scheduleOperations,
  serviceTemplateItems,
  serviceTemplates,
  vehicles,
  warrantyPlans,
} from '../db/schema.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'
import { buildPlanView, insertSchedule, todayIso } from './plan-view.ts'

export const planRoutes = new Hono<AppEnv>()

planRoutes.use('*', auth)

async function ownedPlan(dealerId: string, planId: string) {
  const plan = (
    await db
      .select()
      .from(warrantyPlans)
      .where(and(eq(warrantyPlans.dealerId, dealerId), eq(warrantyPlans.id, planId)))
      .limit(1)
  ).at(0)
  if (!plan) throw new ApiError(404, 'not_found')
  return plan
}

async function currentMileageOf(vehicleId: string): Promise<number> {
  const row = (
    await db
      .select({ currentMileage: vehicles.currentMileage })
      .from(vehicles)
      .where(eq(vehicles.id, vehicleId))
      .limit(1)
  ).at(0)
  return row?.currentMileage ?? 0
}

planRoutes.get('/', async (c) => {
  const { dealerId, units } = c.get('auth')
  const vehicleId = c.req.query('vehicleId')
  const plans = await db
    .select()
    .from(warrantyPlans)
    .where(
      vehicleId
        ? and(eq(warrantyPlans.dealerId, dealerId), eq(warrantyPlans.vehicleId, vehicleId))
        : eq(warrantyPlans.dealerId, dealerId),
    )
    .orderBy(desc(warrantyPlans.startDate))
    .limit(200)

  const today = todayIso()
  const views = []
  for (const plan of plans) {
    const mileage = await currentMileageOf(plan.vehicleId)
    views.push(
      await buildPlanView(plan, {
        today,
        units,
        currentMileage: mileage,
        completedScheduleItemIds: new Set(),
      }),
    )
  }
  return c.json({ plans: views })
})

planRoutes.post('/', requirePerm('plan:write'), validate('json', planInput), async (c) => {
  const { dealerId } = c.get('auth')
  const body = c.req.valid('json')

  const vehicle = (
    await db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(and(eq(vehicles.dealerId, dealerId), eq(vehicles.id, body.vehicleId)))
      .limit(1)
  ).at(0)
  if (!vehicle) throw new ApiError(404, 'not_found', 'Vehicle not found')

  const created = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(warrantyPlans)
      .values({
        dealerId,
        vehicleId: body.vehicleId,
        name: body.name,
        type: body.type,
        startDate: body.startDate,
        endDate: body.endDate,
        startMileage: body.startMileage,
        mileageLimit: body.mileageLimit,
        deductibleCents: body.deductibleCents,
        notes: body.notes,
      })
      .returning()
    const plan = inserted.at(0)
    if (!plan) throw new Error('Failed to insert plan')

    if (body.coveredItems.length > 0) {
      await tx
        .insert(coveredItems)
        .values(body.coveredItems.map((ci) => ({ planId: plan.id, ...ci })))
    }
    await insertSchedule(tx, plan.id, body.schedule, body.startDate)
    return plan
  })
  return c.json({ plan: created }, 201 as 200)
})

planRoutes.post(
  '/from-template',
  requirePerm('plan:write'),
  validate('json', planFromTemplateInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const body = c.req.valid('json')

    const vehicle = (
      await db
        .select({ id: vehicles.id })
        .from(vehicles)
        .where(and(eq(vehicles.dealerId, dealerId), eq(vehicles.id, body.vehicleId)))
        .limit(1)
    ).at(0)
    if (!vehicle) throw new ApiError(404, 'not_found', 'Vehicle not found')

    const template = (
      await db
        .select()
        .from(serviceTemplates)
        .where(
          and(eq(serviceTemplates.dealerId, dealerId), eq(serviceTemplates.id, body.templateId)),
        )
        .limit(1)
    ).at(0)
    if (!template) throw new ApiError(404, 'not_found', 'Template not found')

    const templateItemList = await db
      .select()
      .from(serviceTemplateItems)
      .where(eq(serviceTemplateItems.templateId, template.id))
      .orderBy(serviceTemplateItems.sortOrder)

    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(warrantyPlans)
        .values({
          dealerId,
          vehicleId: body.vehicleId,
          name: body.name ?? template.name,
          type: 'dealer_warranty',
          startDate: body.startDate,
          endDate: null,
          startMileage: body.startMileage,
          mileageLimit: null,
          deductibleCents: null,
          notes: template.description,
        })
        .returning()
      const plan = inserted.at(0)
      if (!plan) throw new Error('Failed to insert plan')

      await insertSchedule(
        tx,
        plan.id,
        templateItemList.map((item) => ({
          title: item.title,
          description: item.description,
          dueMileage: item.dueMileage,
          dueMonths: item.dueMonths,
          operations: item.operations,
        })),
        body.startDate,
      )
      return plan
    })
    return c.json({ plan: created }, 201 as 200)
  },
)

planRoutes.get('/:id', async (c) => {
  const { dealerId, units } = c.get('auth')
  const plan = await ownedPlan(dealerId, c.req.param('id'))
  const view = await buildPlanView(plan, {
    today: todayIso(),
    units,
    currentMileage: await currentMileageOf(plan.vehicleId),
    completedScheduleItemIds: new Set(),
  })
  return c.json({ plan: view })
})

planRoutes.patch(
  '/:id',
  requirePerm('plan:write'),
  validate('json', planUpdateInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const plan = await ownedPlan(dealerId, c.req.param('id'))
    const body = c.req.valid('json')

    const { coveredItems: coveredReplace, schedule: scheduleReplace, ...fields } = body

    await db.transaction(async (tx) => {
      const patch = { ...fields, updatedAt: new Date() }
      if (Object.keys(patch).length > 1) {
        await tx.update(warrantyPlans).set(patch).where(eq(warrantyPlans.id, plan.id))
      }

      if (coveredReplace !== undefined) {
        await tx.delete(coveredItems).where(eq(coveredItems.planId, plan.id))
        if (coveredReplace.length > 0) {
          await tx
            .insert(coveredItems)
            .values(coveredReplace.map((ci) => ({ planId: plan.id, ...ci })))
        }
      }

      if (scheduleReplace !== undefined) {
        const oldItems = await tx
          .select({ id: scheduleItems.id })
          .from(scheduleItems)
          .where(eq(scheduleItems.planId, plan.id))
        for (const old of oldItems) {
          await tx.delete(scheduleOperations).where(eq(scheduleOperations.scheduleItemId, old.id))
        }
        await tx.delete(scheduleItems).where(eq(scheduleItems.planId, plan.id))
        const startDate = (fields.startDate ?? plan.startDate) as string
        await insertSchedule(tx, plan.id, scheduleReplace, startDate)
      }
    })
    return c.json({ ok: true })
  },
)

planRoutes.post('/:id/save-as-template', requirePerm('template:write'), async (c) => {
  const { dealerId } = c.get('auth')
  const plan = await ownedPlan(dealerId, c.req.param('id'))
  const body = (await c.req.json().catch(() => ({}))) as { name?: string }

  const items = await db
    .select()
    .from(scheduleItems)
    .where(eq(scheduleItems.planId, plan.id))
    .orderBy(scheduleItems.sortOrder)
  const itemIds = items.map((it) => it.id)
  const ops = itemIds.length
    ? await db
        .select()
        .from(scheduleOperations)
        .where(inArray(scheduleOperations.scheduleItemId, itemIds))
    : []

  const created = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(serviceTemplates)
      .values({
        dealerId,
        name: body.name ?? `${plan.name} (template)`,
        description: plan.notes,
      })
      .returning()
    const template = inserted.at(0)
    if (!template) throw new Error('Failed to insert template')

    for (const [index, item] of items.entries()) {
      const itemOps = ops.filter((op) => op.scheduleItemId === item.id)
      await tx.insert(serviceTemplateItems).values({
        templateId: template.id,
        title: item.title,
        description: item.description,
        dueMileage: item.dueMileage,
        dueMonths: item.dueMonths,
        sortOrder: index,
        operations: itemOps.map((op) => ({
          name: op.name,
          category: op.category,
          partNumber: op.partNumber,
          quantity: op.quantity,
          notes: op.notes,
        })),
      })
    }
    return template
  })
  return c.json({ template: created }, 201 as 200)
})
