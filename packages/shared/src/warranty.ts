import { DUE_SOON_DAYS, DUE_SOON_KM, DUE_SOON_MI, EXPIRING_DAYS } from './constants.ts'
import type { Units } from './enums.ts'

// All dates are plain ISO calendar dates: 'YYYY-MM-DD'. Keeping them as strings
// avoids timezone drift between server and clients.

export type ScheduleStatus = 'completed' | 'overdue' | 'due_soon' | 'upcoming'
export type PlanHealth = 'on_track' | 'due_soon' | 'at_risk' | 'expired'

export interface ScheduleDue {
  dueMileage: number | null
  dueMonths: number | null
  dueDate: string | null
}

export interface ScheduleStatusInput {
  due: ScheduleDue
  planStartDate: string
  currentMileage: number
  today: string
  hasCompletedOrder: boolean
  units: Units
}

const MS_DAY = 86_400_000

function toUtc(iso: string): Date {
  const [y, m, d] = iso.split('-')
  return new Date(Date.UTC(Number(y), Number(m ?? '1') - 1, Number(d ?? '1')))
}

function isoDate(dt: Date): string {
  return dt.toISOString().slice(0, 10)
}

/** Whole days from `b` to `a` (positive when `a` is later). */
export function diffDays(a: string, b: string): number {
  return Math.round((toUtc(a).getTime() - toUtc(b).getTime()) / MS_DAY)
}

/** Calendar-month arithmetic on an ISO date, clamping to the month length. */
export function addMonths(iso: string, months: number): string {
  const dt = toUtc(iso)
  const total = dt.getUTCMonth() + months
  const year = dt.getUTCFullYear() + Math.floor(total / 12)
  const month = ((total % 12) + 12) % 12
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return isoDate(new Date(Date.UTC(year, month, Math.min(dt.getUTCDate(), daysInMonth))))
}

/** Explicit due date wins; otherwise months from the plan start. */
export function resolveDueDate(due: ScheduleDue, planStartDate: string): string | null {
  if (due.dueDate) return due.dueDate
  if (due.dueMonths !== null) return addMonths(planStartDate, due.dueMonths)
  return null
}

export function computeScheduleStatus(input: ScheduleStatusInput): ScheduleStatus {
  const { due, planStartDate, currentMileage, today, hasCompletedOrder, units } = input
  if (hasCompletedOrder) return 'completed'

  const dd = resolveDueDate(due, planStartDate)
  const dateOverdue = dd !== null && diffDays(today, dd) > 0
  const mileageOverdue = due.dueMileage !== null && currentMileage >= due.dueMileage
  if (dateOverdue || mileageOverdue) return 'overdue'

  const daysUntil = dd !== null ? diffDays(dd, today) : null
  const dateDueSoon = daysUntil !== null && daysUntil >= 0 && daysUntil <= DUE_SOON_DAYS
  const threshold = units === 'km' ? DUE_SOON_KM : DUE_SOON_MI
  const mileageDueSoon =
    due.dueMileage !== null &&
    due.dueMileage > currentMileage &&
    due.dueMileage - currentMileage <= threshold
  if (dateDueSoon || mileageDueSoon) return 'due_soon'

  return 'upcoming'
}

export interface PlanShape {
  endDate: string | null
  mileageLimit: number | null
}

export interface PlanHealthInput {
  currentMileage: number
  today: string
}

export function computePlanHealth(
  plan: PlanShape,
  itemStatuses: ScheduleStatus[],
  input: PlanHealthInput,
): PlanHealth {
  const dateExpired = plan.endDate !== null && diffDays(input.today, plan.endDate) > 0
  const mileageExpired = plan.mileageLimit !== null && input.currentMileage >= plan.mileageLimit
  if (dateExpired || mileageExpired) return 'expired'
  if (itemStatuses.includes('overdue')) return 'at_risk'
  if (itemStatuses.includes('due_soon')) return 'due_soon'
  return 'on_track'
}

/** Plan ends within EXPIRING_DAYS (or has already passed). */
export function isPlanExpiringSoon(plan: PlanShape, today: string): boolean {
  if (plan.endDate === null) return false
  const days = diffDays(plan.endDate, today)
  return days >= 0 && days <= EXPIRING_DAYS
}

export { DUE_SOON_DAYS, DUE_SOON_KM, DUE_SOON_MI, EXPIRING_DAYS }
