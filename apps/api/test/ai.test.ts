import { beforeAll, describe, expect, it } from 'vitest'
import { api, freshSeed, jsonOf, login, pdfBytes, required } from './helpers.ts'

beforeAll(freshSeed)

async function uploadDoc(token: string, vehicleId: string): Promise<string> {
  const res = await jsonOf<{ document: { id: string } }>(
    await api(token, '/api/documents', {
      method: 'POST',
      body: (() => {
        const form = new FormData()
        form.set('file', new File([pdfBytes('invoice')], 'inv.pdf', { type: 'application/pdf' }))
        form.set('vehicleId', vehicleId)
        form.set('type', 'invoice')
        return form
      })(),
    }),
  )
  return res.document.id
}

async function setup(): Promise<{
  admin: string
  advisor: string
  tech: string
  viewer: string
  v1: string
  v3: string
}> {
  const admin = await login('admin@primeauto.com')
  // Opt the demo dealer into AI with a comfortable cap.
  const patched = await api(admin, '/api/dealer', {
    method: 'PATCH',
    body: JSON.stringify({ aiEnabled: true, aiMonthlyCostCapCents: 50_000 }),
  })
  expect(patched.status).toBe(200)

  const advisor = await login('advisor@primeauto.com')
  const tech = await login('tech@primeauto.com')
  const viewer = await login('viewer@primeauto.com')
  const vehicles = (
    await jsonOf<{ vehicles: { id: string; vin: string }[] }>(await api(advisor, '/api/vehicles'))
  ).vehicles
  const v1 = required(vehicles.find((v) => v.vin.endsWith('001')))
  const v3 = required(vehicles.find((v) => v.vin.endsWith('003')))
  return { admin, advisor, tech, viewer, v1: v1.id, v3: v3.id }
}

describe('document reader (mock provider)', () => {
  let ctx: Awaited<ReturnType<typeof setup>>

  beforeAll(async () => {
    ctx = await setup()
  })

  it('refuses AI work for a dealer that has not opted in', async () => {
    const owner = await login('owner@othermotors.com')
    const res = await api(owner, '/api/ai/extract', {
      method: 'POST',
      body: JSON.stringify({ documentIds: ['00000000-0000-0000-0000-000000000000'] }),
    })
    expect(res.status).toBe(403)
    const body = await jsonOf<{ error: { code: string } }>(res)
    expect(body.error.code).toBe('ai_disabled')
  })

  it('reads a document into a pending draft with a matched vehicle', async () => {
    const docId = await uploadDoc(ctx.advisor, ctx.v1)
    const run = await jsonOf<{ jobId: string }>(
      await api(ctx.advisor, '/api/ai/extract', {
        method: 'POST',
        body: JSON.stringify({ documentIds: [docId] }),
      }),
    )
    expect(run.jobId).toBeTruthy()

    const { job } = await jsonOf<{ job: { status: string; draftId: string | null } }>(
      await api(ctx.advisor, `/api/ai/jobs/${run.jobId}`),
    )
    expect(job.status).toBe('succeeded')
    expect(job.draftId).toBeTruthy()

    const { drafts } = await jsonOf<{
      drafts: { id: string; type: string; status: string; payload: Record<string, unknown> }[]
    }>(await api(ctx.advisor, '/api/ai/drafts?type=service_record&status=pending'))
    expect(drafts.length).toBe(1)
    const payload = required(drafts.at(0)).payload as {
      vehicleMatch: { strategy: string; vehicleId: string | null }
      odometer: { value: number | null }
    }
    expect(payload.vehicleMatch.strategy).toBe('vin')
    expect(payload.vehicleMatch.vehicleId).toBe(ctx.v1)
    expect(payload.odometer.value).toBe(35_200)

    ctxState.draftId = required(drafts.at(0)).id
    ctxState.payload = required(drafts.at(0)).payload
  })

  it('TECHNICIAN cannot approve drafts', async () => {
    const res = await api(ctx.tech, `/api/ai/drafts/${ctxState.draftId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ payload: ctxState.payload }),
    })
    expect(res.status).toBe(403)
  })

  it('approving the draft creates a completed order linked to the document and fulfills the schedule', async () => {
    const approved = await jsonOf<{ ok: boolean; orderId: string }>(
      await api(ctx.advisor, `/api/ai/drafts/${ctxState.draftId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ payload: ctxState.payload }),
      }),
    )
    expect(approved.ok).toBe(true)
    expect(approved.orderId).toBeTruthy()

    const detail = await jsonOf<{
      plans: { schedule: { status: string; dueMileage: number | null }[] }[]
      orders: { id: string; status: string; proofMissing: boolean; documents: string[] }[]
      documents: { id: string }[]
    }>(await api(ctx.advisor, `/api/vehicles/${ctx.v1}`))

    const slot = required(detail.plans.at(0)).schedule.find((s) => s.dueMileage === 35_000)
    expect(slot?.status).toBe('completed')

    const order = detail.orders.find((o) => o.id === approved.orderId)
    expect(order?.status).toBe('completed')
    expect(order?.proofMissing).toBe(false)
    expect(order?.documents.length).toBe(1)
  })
})

describe('plan builder (mock provider)', () => {
  let ctx: Awaited<ReturnType<typeof setup>>

  beforeAll(async () => {
    ctx = await setup()
  })

  it('builds and approves a plan from documents', async () => {
    const doc1 = await uploadDoc(ctx.advisor, ctx.v3)
    const doc2 = await uploadDoc(ctx.advisor, ctx.v3)
    const today = new Date().toISOString().slice(0, 10)
    const run = await jsonOf<{ jobId: string }>(
      await api(ctx.advisor, '/api/ai/plan-extract', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: ctx.v3,
          documentIds: [doc1, doc2],
          startDate: today,
          startMileage: 12_300,
        }),
      }),
    )
    const { job } = await jsonOf<{ job: { status: string } }>(
      await api(ctx.advisor, `/api/ai/jobs/${run.jobId}`),
    )
    expect(job.status).toBe('succeeded')

    const { drafts } = await jsonOf<{
      drafts: { id: string; payload: Record<string, unknown> }[]
    }>(await api(ctx.advisor, '/api/ai/drafts?type=warranty_plan&status=pending'))
    expect(drafts.length).toBe(1)

    const approved = await jsonOf<{ ok: boolean; planId: string }>(
      await api(ctx.admin, `/api/ai/drafts/${required(drafts.at(0)).id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ payload: required(drafts.at(0)).payload }),
      }),
    )
    expect(approved.ok).toBe(true)

    const plans = await jsonOf<{
      plans: { id: string; name: string; schedule: unknown[]; coveredItems: unknown[] }[]
    }>(await api(ctx.advisor, `/api/plans?vehicleId=${ctx.v3}`))
    const plan = plans.plans.find((p) => p.id === approved.planId)
    expect(plan?.name).toBe('Extended warranty Gold')
    expect(plan?.schedule.length).toBe(3)
    expect(plan?.coveredItems.length).toBe(3)
  })
})

describe('usage, cap and permissions', () => {
  let ctx: Awaited<ReturnType<typeof setup>>

  beforeAll(async () => {
    ctx = await setup()
  })

  it('VIEWER cannot read AI usage', async () => {
    const res = await api(ctx.viewer, '/api/ai/usage')
    expect(res.status).toBe(403)
  })

  it('reports the month usage with calls and cost', async () => {
    const { usage } = await jsonOf<{
      usage: { calls: number; inputTokens: number; costCents: number }
    }>(await api(ctx.admin, '/api/ai/usage'))
    expect(usage.calls).toBeGreaterThan(0)
    expect(usage.costCents).toBeGreaterThan(0)
  })

  it('blocks calls once the monthly cap is reached', async () => {
    await api(ctx.admin, '/api/dealer', {
      method: 'PATCH',
      body: JSON.stringify({ aiMonthlyCostCapCents: 1 }),
    })
    const docId = await uploadDoc(ctx.advisor, ctx.v1)
    const res = await api(ctx.advisor, '/api/ai/extract', {
      method: 'POST',
      body: JSON.stringify({ documentIds: [docId] }),
    })
    expect(res.status).toBe(403)
    const body = await jsonOf<{ error: { code: string } }>(res)
    expect(body.error.code).toBe('ai_cap_exceeded')
  })
})

describe('assistant (mock provider)', () => {
  let ctx: Awaited<ReturnType<typeof setup>>

  beforeAll(async () => {
    ctx = await setup()
  })

  it('VIEWER cannot use the assistant', async () => {
    const res = await api(ctx.viewer, '/api/assistant/threads', {
      method: 'POST',
      body: JSON.stringify({ title: 'test' }),
    })
    expect(res.status).toBe(403)
  })

  it('creates a thread, streams an answer and persists both messages', async () => {
    const { thread } = await jsonOf<{ thread: { id: string } }>(
      await api(ctx.advisor, '/api/assistant/threads', {
        method: 'POST',
        body: JSON.stringify({ title: 'Cover status' }),
      }),
    )
    const res = await api(ctx.advisor, `/api/assistant/threads/${thread.id}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        messages: [
          {
            id: 'm1',
            role: 'user',
            parts: [{ type: 'text', text: 'Which vehicles are overdue?' }],
          },
        ],
      }),
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/event-stream')

    const { messages } = await jsonOf<{ messages: { role: string }[] }>(
      await api(ctx.advisor, `/api/assistant/threads/${thread.id}/messages`),
    )
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant'])
  })
})

// Shared across the file so tests can hand the draft to each other.
const ctxState: { draftId: string; payload: Record<string, unknown> } = {
  draftId: '',
  payload: {},
}
