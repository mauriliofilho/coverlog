import type { DashboardItem } from '@coverlog/shared'
import { isPlanExpiringSoon } from '@coverlog/shared'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { type AppEnv, auth } from '../auth/middleware.ts'
import { db } from '../db/client.ts'
import { customers, serviceOrders, vehicles, warrantyPlans } from '../db/schema.ts'
import { buildPlanView, todayIso } from './plan-view.ts'

export const dashboardRoutes = new Hono<AppEnv>()

dashboardRoutes.use('*', auth)

dashboardRoutes.get('/', async (c) => {
  const { dealerId, units } = c.get('auth')
  const today = todayIso()

  const plans = await db
    .select()
    .from(warrantyPlans)
    .where(and(eq(warrantyPlans.dealerId, dealerId), eq(warrantyPlans.status, 'active')))
    .orderBy(desc(warrantyPlans.startDate))
    .limit(500)

  const vehicleIds = [...new Set(plans.map((p) => p.vehicleId))]

  const vehicleRows = vehicleIds.length
    ? await db
        .select({ vehicle: vehicles, customerName: customers.name })
        .from(vehicles)
        .leftJoin(customers, eq(customers.id, vehicles.customerId))
        .where(inArray(vehicles.id, vehicleIds))
    : []
  const vehicleById = new Map(vehicleRows.map((r) => [r.vehicle.id, r]))

  const completedLinks = await db
    .select({ scheduleItemId: serviceOrders.scheduleItemId })
    .from(serviceOrders)
    .where(and(eq(serviceOrders.dealerId, dealerId), eq(serviceOrders.status, 'completed')))
  const completedScheduleItemIds = new Set(
    completedLinks.flatMap((row) => (row.scheduleItemId ? [row.scheduleItemId] : [])),
  )

  const upcoming: DashboardItem[] = []
  const overdue: DashboardItem[] = []
  let plansExpiring = 0

  for (const plan of plans) {
    const entry = vehicleById.get(plan.vehicleId)
    const mileage = entry?.vehicle.currentMileage ?? 0
    const view = await buildPlanView(plan, {
      today,
      units,
      currentMileage: mileage,
      completedScheduleItemIds,
    })
    if (isPlanExpiringSoon(plan, today)) plansExpiring += 1

    for (const slot of view.schedule) {
      if (slot.status !== 'due_soon' && slot.status !== 'overdue') continue
      const item: DashboardItem = {
        vehicleId: plan.vehicleId,
        planId: plan.id,
        planName: plan.name,
        plate: entry?.vehicle.plate ?? null,
        make: entry?.vehicle.make ?? '',
        model: entry?.vehicle.model ?? '',
        customerName: entry?.customerName ?? null,
        title: slot.title,
        dueDate: slot.dueDate,
        dueMileage: slot.dueMileage,
        status: slot.status,
      }
      if (slot.status === 'overdue') overdue.push(item)
      else upcoming.push(item)
    }
  }

  const byDate = (a: DashboardItem, b: DashboardItem): number =>
    (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31')
  upcoming.sort(byDate)
  overdue.sort(byDate)

  const proofMissingRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(serviceOrders)
    .where(
      and(
        eq(serviceOrders.dealerId, dealerId),
        eq(serviceOrders.status, 'completed'),
        sql`not exists (select 1 from document d where d.order_id = ${serviceOrders.id})`,
      ),
    )

  return c.json({
    vehiclesUnderCover: vehicleIds.length,
    dueSoon: upcoming.length,
    overdue: overdue.length,
    proofMissing: proofMissingRows.at(0)?.count ?? 0,
    plansExpiring,
    upcoming: upcoming.slice(0, 20),
    overdueList: overdue.slice(0, 20),
  })
})
