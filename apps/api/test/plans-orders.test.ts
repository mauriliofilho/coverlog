import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { api, freshSeed, jsonOf, login, required } from './helpers.ts'

beforeAll(freshSeed)

interface ScheduleView {
  id: string
  title: string
  dueMileage: number | null
  dueDate: string | null
  status: string
  operations: { name: string; category: string }[]
}

interface PlanView {
  id: string
  name: string
  schedule: ScheduleView[]
  health: string
}

describe('plans', () => {
  it('creates a plan from a template with schedule and operations', async () => {
    const token = await login('advisor@primeauto.com')
    const { vehicles, templates } = {
      vehicles: (
        await jsonOf<{ vehicles: { id: string; make: string; model: string }[] }>(
          await api(token, '/api/vehicles'),
        )
      ).vehicles,
      templates: (
        await jsonOf<{ templates: { id: string; name: string }[] }>(
          await api(token, '/api/templates'),
        )
      ).templates,
    }
    const corolla = required(vehicles.find((v) => v.model === 'Corolla'))
    const template = required(templates.at(0))
    const today = new Date().toISOString().slice(0, 10)

    const created = await api(token, '/api/plans/from-template', {
      method: 'POST',
      body: JSON.stringify({
        vehicleId: corolla.id,
        templateId: template.id,
        startDate: today,
        startMileage: 12_000,
      }),
    })
    expect(created.status).toBe(201)
    const { plan } = await jsonOf<{ plan: { id: string } }>(created)

    const view = await jsonOf<{ plan: PlanView }>(await api(token, `/api/plans/${plan.id}`))
    expect(view.plan.schedule.length).toBe(5)
    expect(view.plan.schedule.every((s) => s.operations.length === 3)).toBe(true)
    // Template mileages are absolute km marks, so the Corolla (12,300 km) has
    // already passed the 10,000 km slot — the schedule must show that.
    expect(view.plan.schedule[0]?.status).toBe('overdue')
    expect(view.plan.schedule.slice(1).every((s) => s.status === 'upcoming')).toBe(true)
    expect(view.plan.health).toBe('at_risk')
    expect(view.plan.schedule[0]?.dueDate).not.toBeNull()
  })

  it('updates plan fields and cancels', async () => {
    const token = await login('advisor@primeauto.com')
    const plans = await jsonOf<{ plans: PlanView[] }>(await api(token, '/api/plans'))
    const pulse = required(plans.plans.find((p) => p.name === 'Pulse maintenance plan'))
    const res = await api(token, `/api/plans/${pulse.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'cancelled', notes: 'Customer moved away' }),
    })
    expect(res.status).toBe(200)
  })
})

describe('orders', () => {
  it('creates a pre-filled order from a schedule slot and completes it', async () => {
    const token = await login('advisor@primeauto.com')
    const vehicles = (
      await jsonOf<{ vehicles: { id: string; vin: string }[] }>(await api(token, '/api/vehicles'))
    ).vehicles
    const v1 = required(vehicles.find((v) => v.vin.endsWith('001')))
    const detail = await jsonOf<{
      plans: PlanView[]
    }>(await api(token, `/api/vehicles/${v1.id}`))
    const slot = required(
      required(detail.plans.at(0)).schedule.find((s) => s.status === 'upcoming'),
    )
    const today = new Date().toISOString().slice(0, 10)

    const created = await jsonOf<{ order: { id: string; number: string } }>(
      await api(token, '/api/orders/from-schedule', {
        method: 'POST',
        body: JSON.stringify({ scheduleItemId: slot.id }),
      }),
    )
    expect(created.order.number).toBeTruthy()

    const orderView = await jsonOf<{
      order: { items: { id: string; done: boolean }[]; status: string; proofMissing: boolean }
    }>(await api(token, `/api/orders/${created.order.id}`))
    expect(orderView.order.items.length).toBe(3)
    expect(orderView.order.status).toBe('scheduled')

    const first = required(orderView.order.items.at(0))
    const tick = await api(token, `/api/orders/${created.order.id}/items/${first.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ done: true }),
    })
    expect(tick.status).toBe(200)

    const completed = await jsonOf<{ order: { status: string; completedAt: string | null } }>(
      await api(token, `/api/orders/${created.order.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ completedAt: today, odometer: 12_500 }),
      }),
    )
    expect(completed.order.status).toBe('completed')
    expect(completed.order.completedAt).toBe(today)
  })
})

describe('dashboard', () => {
  // Fresh seed: earlier tests in this file mutate plans and orders.
  beforeEach(freshSeed)

  it('counts and lists match the seeded world', async () => {
    const token = await login('admin@primeauto.com')
    const dash = await jsonOf<{
      vehiclesUnderCover: number
      dueSoon: number
      overdue: number
      proofMissing: number
      plansExpiring: number
      overdueList: { title: string; status: string }[]
    }>(await api(token, '/api/dashboard'))

    expect(dash.vehiclesUnderCover).toBe(4)
    expect(dash.overdue).toBe(1) // v1 35,000 km slot at 38,500 km
    expect(dash.overdueList[0]?.status).toBe('overdue')
    expect(dash.proofMissing).toBe(2) // OS-00002 and OS-00005 completed without documents
    expect(dash.plansExpiring).toBe(1) // P4 ends within 30 days
    expect(dash.dueSoon).toBe(1) // v5 28,000 km slot
  })
})
