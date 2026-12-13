import {
  addMonths,
  computePlanHealth,
  computeScheduleStatus,
  type PlanHealth,
  resolveDueDate,
  type ScheduleStatus,
  type Units,
} from '@coverlog/shared'
import { eq, inArray } from 'drizzle-orm'
import { db } from '../db/client.ts'
import {
  coveredItems,
  scheduleItems,
  scheduleOperations,
  type warrantyPlans,
} from '../db/schema.ts'

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

export type PlanRow = typeof warrantyPlans.$inferSelect

export interface OperationView {
  id: string
  name: string
  category: string
  partNumber: string | null
  quantity: number
  notes: string | null
}

export interface ScheduleView {
  id: string
  title: string
  description: string | null
  dueMileage: number | null
  dueMonths: number | null
  dueDate: string | null
  sortOrder: number
  status: ScheduleStatus
  operations: OperationView[]
}

export interface PlanView {
  id: string
  vehicleId: string
  name: string
  type: string
  startDate: string
  endDate: string | null
  startMileage: number
  mileageLimit: number | null
  deductibleCents: number | null
  notes: string | null
  status: string
  coveredItems: { id: string; name: string; category: string | null; notes: string | null }[]
  schedule: ScheduleView[]
  health: PlanHealth
}

/** Resolved due date for a schedule item (explicit date, else months from start). */
export function itemDueDate(
  item: { dueMileage: number | null; dueMonths: number | null; dueDate: string | null },
  planStartDate: string,
): string | null {
  return resolveDueDate(item, planStartDate) ?? item.dueDate
}

export async function buildPlanView(
  plan: PlanRow,
  opts: {
    today: string
    units: Units
    currentMileage: number
    completedScheduleItemIds: Set<string>
  },
): Promise<PlanView> {
  const items = await db
    .select()
    .from(scheduleItems)
    .where(eq(scheduleItems.planId, plan.id))
    .orderBy(scheduleItems.sortOrder)

  const ops = items.length
    ? await db
        .select()
        .from(scheduleOperations)
        .where(
          inArray(
            scheduleOperations.scheduleItemId,
            items.map((it) => it.id),
          ),
        )
    : []
  const opsByItem = new Map<string, OperationView[]>()
  for (const op of ops) {
    const list = opsByItem.get(op.scheduleItemId) ?? []
    list.push({
      id: op.id,
      name: op.name,
      category: op.category,
      partNumber: op.partNumber,
      quantity: op.quantity,
      notes: op.notes,
    })
    opsByItem.set(op.scheduleItemId, list)
  }

  const schedule: ScheduleView[] = items.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    dueMileage: item.dueMileage,
    dueMonths: item.dueMonths,
    dueDate: itemDueDate(item, plan.startDate),
    sortOrder: item.sortOrder,
    status: computeScheduleStatus({
      due: {
        dueMileage: item.dueMileage,
        dueMonths: item.dueMonths,
        dueDate: item.dueDate,
      },
      planStartDate: plan.startDate,
      currentMileage: opts.currentMileage,
      today: opts.today,
      hasCompletedOrder: opts.completedScheduleItemIds.has(item.id),
      units: opts.units,
    }),
    operations: opsByItem.get(item.id) ?? [],
  }))

  const covered = await db.select().from(coveredItems).where(eq(coveredItems.planId, plan.id))

  return {
    id: plan.id,
    vehicleId: plan.vehicleId,
    name: plan.name,
    type: plan.type,
    startDate: plan.startDate,
    endDate: plan.endDate,
    startMileage: plan.startMileage,
    mileageLimit: plan.mileageLimit,
    deductibleCents: plan.deductibleCents,
    notes: plan.notes,
    status: plan.status,
    coveredItems: covered.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      notes: c.notes,
    })),
    schedule,
    health: computePlanHealth(
      { endDate: plan.endDate, mileageLimit: plan.mileageLimit },
      schedule.map((s) => s.status),
      { currentMileage: opts.currentMileage, today: opts.today },
    ),
  }
}

/** Create schedule rows (with operations) from template-shaped items. */
export interface ScheduleSeed {
  title: string
  description: string | null
  dueMileage: number | null
  dueMonths: number | null
  operations: {
    name: string
    category: string
    partNumber: string | null
    quantity: number
    notes: string | null
  }[]
}

export async function insertSchedule(
  tx: Pick<typeof db, 'insert'>,
  planId: string,
  items: ScheduleSeed[],
  planStartDate: string,
): Promise<void> {
  for (const [index, item] of items.entries()) {
    const dueDate = item.dueMonths !== null ? addMonths(planStartDate, item.dueMonths) : null
    const inserted = await tx
      .insert(scheduleItems)
      .values({
        planId,
        title: item.title,
        description: item.description,
        dueMileage: item.dueMileage,
        dueMonths: item.dueMonths,
        dueDate,
        sortOrder: index,
      })
      .returning({ id: scheduleItems.id })
    const itemId = inserted.at(0)?.id
    if (!itemId) throw new Error('Failed to insert schedule item')
    if (item.operations.length > 0) {
      await tx.insert(scheduleOperations).values(
        item.operations.map((op) => ({
          scheduleItemId: itemId,
          name: op.name,
          category: op.category as typeof scheduleOperations.$inferInsert.category,
          partNumber: op.partNumber,
          quantity: op.quantity,
          notes: op.notes,
        })),
      )
    }
  }
}
