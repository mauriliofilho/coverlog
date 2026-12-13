import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { db } from '../db/client.ts'
import { dealers, vehicles } from '../db/schema.ts'
import { env } from '../env.ts'
import { aiConfigured, modelId } from './provider.ts'

/**
 * Live AI evaluation (`pnpm ai:eval`).
 * Generates a sample invoice image, pushes it through the REAL extraction
 * pipeline (upload → job → draft), and scores the extracted fields.
 */

const API = `http://localhost:${env.API_PORT}`

async function login(): Promise<string> {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@primeauto.com', password: 'demo1234' }),
  })
  const body = (await res.json()) as { token: string }
  return body.token
}

async function ensureAiEnabled(): Promise<void> {
  await db.update(dealers).set({ aiEnabled: true }).where(eq(dealers.slug, 'prime-auto'))
}

/** A realistic invoice as SVG → PNG: exercises every extracted field. */
async function invoicePng(): Promise<Uint8Array> {
  const svg = `
  <svg width="800" height="500" xmlns="http://www.w3.org/2000/svg">
    <rect width="800" height="500" fill="white"/>
    <text x="40" y="60" font-size="28" font-weight="bold" fill="black">INVOICE</text>
    <text x="560" y="60" font-size="16" fill="black">Invoice #: INV-2026-0088</text>
    <text x="40" y="100" font-size="16" fill="black">Auto Center Prime Ltda</text>
    <text x="40" y="125" font-size="16" fill="black">Service date: 2026-12-05</text>
    <text x="40" y="150" font-size="16" fill="black">Odometer: 35200 km</text>
    <text x="40" y="175" font-size="16" fill="black">VIN: 9BWZZZ537NP001001</text>
    <text x="40" y="200" font-size="16" fill="black">Plate: ABC1D23</text>
    <line x1="40" y1="230" x2="760" y2="230" stroke="black" stroke-width="2"/>
    <text x="40" y="265" font-size="17" fill="black">1. Engine oil change — $90.00</text>
    <text x="40" y="295" font-size="17" fill="black">2. Oil filter replacement — $45.00</text>
    <text x="40" y="325" font-size="17" fill="black">3. General inspection — $20.00</text>
    <line x1="40" y1="350" x2="760" y2="350" stroke="black" stroke-width="2"/>
    <text x="560" y="395" font-size="22" font-weight="bold" fill="black">TOTAL: $155.00</text>
  </svg>`
  return sharp(Buffer.from(svg))
    .png()
    .toBuffer()
    .then((b) => new Uint8Array(b))
}

async function main(): Promise<void> {
  if (!aiConfigured()) {
    console.error('AI_API_KEY missing in .env — cannot run the live evaluation.')
    process.exit(1)
  }
  console.log(`Provider: ${env.AI_PROVIDER} · Model: ${modelId()}`)

  await ensureAiEnabled()
  const token = await login()
  const png = await invoicePng()

  // vehicle id for VIN 9BWZZZ537NP001001
  const vehicleRow = (
    await db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(eq(vehicles.vin, '9BWZZZ537NP001001'))
      .limit(1)
  ).at(0)
  const vehicleId = vehicleRow?.id
  if (!vehicleId) throw new Error('seed vehicle not found')

  const form = new FormData()
  form.set('file', new File([png as never], 'invoice-88.png', { type: 'image/png' }))
  form.set('vehicleId', vehicleId)
  form.set('type', 'invoice')
  form.set('readWithAi', 'true')

  const t0 = Date.now()
  const res = await fetch(`${API}/api/documents`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form,
  })
  if (!res.ok) throw new Error(`upload failed: ${res.status} ${await res.text()}`)
  const { aiJobId } = (await res.json()) as { document: { id: string }; aiJobId: string }
  console.log(`upload ok, job ${aiJobId}`)

  // job is processed synchronously; poll until done
  for (let i = 0; i < 60; i++) {
    const jobRes = await fetch(`${API}/api/ai/jobs/${aiJobId}`, {
      headers: { authorization: `Bearer ${token}` },
    })
    const { job } = (await jobRes.json()) as { job: { status: string; draftId: string | null } }
    if (job.status === 'succeeded' || job.status === 'failed') {
      const latency = Date.now() - t0
      console.log(`job ${job.status} in ${latency}ms`)
      if (job.status === 'failed' || !job.draftId) process.exit(1)
      const draftRes = await fetch(`${API}/api/ai/drafts/${job.draftId}`, {
        headers: { authorization: `Bearer ${token}` },
      })
      const { draft } = (await draftRes.json()) as {
        draft: { payload: Record<string, unknown>; warnings: string[] }
      }
      const p = draft.payload as {
        serviceDate: { value: string | null }
        odometer: { value: number | null }
        vin: { value: string | null }
        plate: { value: string | null }
        workshop: { value: string | null }
        orderNumber: { value: string | null }
        operations: { name: { value: string } }[]
        totals: { totalCents: number | null }
      }

      const expected = {
        serviceDate: '2026-12-05',
        odometer: 35200,
        vin: '9BWZZZ537NP001001',
        plate: 'ABC1D23',
        workshop: 'Auto Center Prime',
        orderNumber: 'INV-2026-0088',
        operations: 3,
        totalCents: 15500,
      }
      const score = (label: string, got: unknown, want: unknown) => {
        const ok = String(got) === String(want)
        console.log(
          `  ${ok ? '✓' : '✗'} ${label}: got ${JSON.stringify(got)} (want ${JSON.stringify(want)})`,
        )
        return ok ? 1 : 0
      }
      console.log('─── extraction accuracy ───')
      let hits = 0
      hits += score('serviceDate', p.serviceDate.value, expected.serviceDate)
      hits += score('odometer', p.odometer.value, expected.odometer)
      hits += score('vin', p.vin.value, expected.vin)
      hits += score('plate', p.plate.value, expected.plate)
      hits += score('workshop', p.workshop.value, expected.workshop)
      hits += score('orderNumber', p.orderNumber.value, expected.orderNumber)
      hits += score('operations count', p.operations.length, expected.operations)
      hits += score('total', p.totals.totalCents, expected.totalCents)
      console.log(
        `─── score: ${hits}/8 fields correct · latency ${latency}ms · provider ${env.AI_PROVIDER}`,
      )
      if (draft.warnings.length) console.log('warnings:', draft.warnings)
      process.exit(0)
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  console.error('job timed out')
  process.exit(1)
}

void main()
