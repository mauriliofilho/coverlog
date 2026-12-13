import { describe, expect, it } from 'vitest'
import {
  addMonths,
  computePlanHealth,
  computeScheduleStatus,
  diffDays,
  isPlanExpiringSoon,
  resolveDueDate,
} from '../src/warranty.ts'

const base = {
  planStartDate: '2026-01-15',
  currentMileage: 10_000,
  today: '2026-12-04',
  hasCompletedOrder: false,
  units: 'km' as const,
}

describe('date helpers', () => {
  it('adds calendar months clamping to month length', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2026-01-15', 12)).toBe('2027-01-15')
  })

  it('diffs days', () => {
    expect(diffDays('2026-12-04', '2026-11-04')).toBe(30)
    expect(diffDays('2026-11-04', '2026-12-04')).toBe(-30)
  })
})

describe('resolveDueDate', () => {
  it('prefers the explicit due date', () => {
    const due = { dueMileage: null, dueMonths: 6, dueDate: '2026-06-01' }
    expect(resolveDueDate(due, '2026-01-15')).toBe('2026-06-01')
  })

  it('derives from months when no explicit date', () => {
    const due = { dueMileage: null, dueMonths: 6, dueDate: null }
    expect(resolveDueDate(due, '2026-01-15')).toBe('2026-07-15')
  })

  it('returns null with no date criteria', () => {
    const due = { dueMileage: 40_000, dueMonths: null, dueDate: null }
    expect(resolveDueDate(due, '2026-01-15')).toBeNull()
  })
})

describe('computeScheduleStatus', () => {
  it('is completed when a completed order is linked', () => {
    const input = { ...base, due: { dueMileage: 999_999, dueMonths: null, dueDate: null } }
    expect(computeScheduleStatus({ ...input, hasCompletedOrder: true })).toBe('completed')
  })

  it('is overdue by mileage', () => {
    const input = {
      ...base,
      currentMileage: 40_000,
      due: { dueMileage: 40_000, dueMonths: null, dueDate: null },
    }
    expect(computeScheduleStatus(input)).toBe('overdue')
  })

  it('is overdue by date', () => {
    const input = {
      ...base,
      due: { dueMileage: null, dueMonths: 3, dueDate: null }, // 2026-04-15, today is 2026-12-04
    }
    expect(computeScheduleStatus(input)).toBe('overdue')
  })

  it('is due soon by mileage within threshold', () => {
    const input = {
      ...base,
      currentMileage: 39_000,
      due: { dueMileage: 40_000, dueMonths: null, dueDate: null },
    }
    expect(computeScheduleStatus(input)).toBe('due_soon')
  })

  it('is not due soon just above the threshold', () => {
    const input = {
      ...base,
      currentMileage: 38_499,
      due: { dueMileage: 40_000, dueMonths: null, dueDate: null },
    }
    expect(computeScheduleStatus(input)).toBe('upcoming')
  })

  it('is due soon by date within 30 days', () => {
    const input = {
      ...base,
      due: { dueMileage: null, dueMonths: null, dueDate: '2026-12-20' },
    }
    expect(computeScheduleStatus(input)).toBe('due_soon')
  })

  it('is upcoming beyond 30 days', () => {
    const input = {
      ...base,
      due: { dueMileage: null, dueMonths: null, dueDate: '2027-01-10' },
    }
    expect(computeScheduleStatus(input)).toBe('upcoming')
  })

  it('uses the miles threshold for mi dealers', () => {
    const input = {
      ...base,
      units: 'mi' as const,
      currentMileage: 39_600,
      due: { dueMileage: 40_000, dueMonths: null, dueDate: null },
    }
    expect(computeScheduleStatus(input)).toBe('due_soon')
  })

  it('is upcoming with no criteria at all', () => {
    const input = { ...base, due: { dueMileage: null, dueMonths: null, dueDate: null } }
    expect(computeScheduleStatus(input)).toBe('upcoming')
  })
})

describe('computePlanHealth', () => {
  const plan = { endDate: null, mileageLimit: null }

  it('is on_track when nothing is due', () => {
    expect(computePlanHealth(plan, ['upcoming'], base)).toBe('on_track')
  })

  it('is at_risk with an overdue item', () => {
    expect(computePlanHealth(plan, ['overdue', 'upcoming'], base)).toBe('at_risk')
  })

  it('is due_soon with only due-soon items', () => {
    expect(computePlanHealth(plan, ['due_soon'], base)).toBe('due_soon')
  })

  it('is expired past the end date', () => {
    expect(computePlanHealth({ ...plan, endDate: '2026-11-30' }, ['upcoming'], base)).toBe(
      'expired',
    )
  })

  it('is expired over the mileage limit', () => {
    expect(
      computePlanHealth({ ...plan, mileageLimit: 50_000 }, ['upcoming'], {
        ...base,
        currentMileage: 50_000,
      }),
    ).toBe('expired')
  })
})

describe('isPlanExpiringSoon', () => {
  it('flags plans ending within 30 days', () => {
    expect(isPlanExpiringSoon({ endDate: '2026-12-20', mileageLimit: null }, '2026-12-04')).toBe(
      true,
    )
  })

  it('ignores plans with distant or no end date', () => {
    expect(isPlanExpiringSoon({ endDate: '2027-12-20', mileageLimit: null }, '2026-12-04')).toBe(
      false,
    )
    expect(isPlanExpiringSoon({ endDate: null, mileageLimit: null }, '2026-12-04')).toBe(false)
  })
})
