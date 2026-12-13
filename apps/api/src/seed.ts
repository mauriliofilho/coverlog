import { addMonths, type ServiceCategory } from '@coverlog/shared'
import { hashPassword } from './auth/password.ts'
import { db, sql } from './db/client.ts'
import {
  coveredItems,
  customers,
  dealers,
  documents,
  memberships,
  scheduleItems,
  scheduleOperations,
  serviceOrderItems,
  serviceOrders,
  serviceTemplateItems,
  serviceTemplates,
  users,
  vehicles,
  warrantyPlans,
} from './db/schema.ts'
import { saveDocument } from './lib/storage.ts'

function dayOffset(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
}

const DEMO_PASSWORD = 'demo1234'

/** Minimal but structurally valid PDF (signature checks pass; one blank page). */
function tinyPdf(text: string): Buffer {
  return Buffer.from(
    `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj
4 0 obj << /Length ${text.length} >> stream
${text}
endstream endobj
trailer << /Root 1 0 R >>
%%EOF
`,
    'latin1',
  )
}

export async function runSeed(): Promise<void> {
  // Idempotent: wipe everything, then rebuild the demo world.
  await sql.unsafe(`TRUNCATE TABLE
    assistant_message, assistant_thread, ai_call_log, ai_draft, ai_job,
    document, service_order_item, service_order, service_template_item,
    service_template, schedule_operation, schedule_item, covered_item,
    warranty_plan, vehicle, customer, session, membership, "user", dealer
    RESTART IDENTITY CASCADE`)

  const demoPassword = await hashPassword(DEMO_PASSWORD)

  // ── Dealers ──
  const dealerRows = await db
    .insert(dealers)
    .values([
      {
        name: 'Prime Auto',
        slug: 'prime-auto',
        locale: 'en' as const,
        currency: 'USD' as const,
        units: 'km' as const,
        aiEnabled: false,
      },
      {
        name: 'Outro Motors',
        slug: 'outro-motors',
        locale: 'pt-BR' as const,
        currency: 'BRL' as const,
      },
    ])
    .returning({ id: dealers.id, slug: dealers.slug })
  const prime = dealerRows.find((d) => d.slug === 'prime-auto')?.id
  const outro = dealerRows.find((d) => d.slug === 'outro-motors')?.id
  if (!prime || !outro) throw new Error('Seed failed to create dealers')

  // ── Users & memberships ──
  const userRows = await db
    .insert(users)
    .values([
      { name: 'Ana Silva', email: 'admin@primeauto.com', passwordHash: demoPassword },
      { name: 'Bruno Lima', email: 'advisor@primeauto.com', passwordHash: demoPassword },
      { name: 'Carla Souza', email: 'tech@primeauto.com', passwordHash: demoPassword },
      { name: 'Duda Reis', email: 'viewer@primeauto.com', passwordHash: demoPassword },
      { name: 'Omar Neto', email: 'owner@othermotors.com', passwordHash: demoPassword },
    ])
    .returning({ id: users.id, email: users.email })
  const userId = (email: string): string => {
    const id = userRows.find((u) => u.email === email)?.id
    if (!id) throw new Error(`Seed missing user ${email}`)
    return id
  }

  await db.insert(memberships).values([
    { dealerId: prime, userId: userId('admin@primeauto.com'), role: 'ADMIN' as const },
    { dealerId: prime, userId: userId('advisor@primeauto.com'), role: 'ADVISOR' as const },
    { dealerId: prime, userId: userId('tech@primeauto.com'), role: 'TECHNICIAN' as const },
    { dealerId: prime, userId: userId('viewer@primeauto.com'), role: 'VIEWER' as const },
    { dealerId: outro, userId: userId('owner@othermotors.com'), role: 'ADMIN' as const },
  ])

  // ── Customers & vehicles (Prime Auto) ──
  const customerRows = await db
    .insert(customers)
    .values([
      {
        dealerId: prime,
        name: 'Marcos Pereira',
        phone: '+55 11 98888-0001',
        email: 'marcos@example.com',
      },
      {
        dealerId: prime,
        name: 'Júlia Ferraz',
        phone: '+55 11 98888-0002',
        email: 'julia@example.com',
      },
      {
        dealerId: prime,
        name: 'Rafael Souza',
        phone: '+55 11 98888-0003',
        email: 'rafael@example.com',
      },
    ])
    .returning({ id: customers.id, name: customers.name })
  const customerId = (name: string): string => {
    const id = customerRows.find((c) => c.name === name)?.id
    if (!id) throw new Error(`Seed missing customer ${name}`)
    return id
  }

  const vehicleRows = await db
    .insert(vehicles)
    .values([
      {
        dealerId: prime,
        customerId: customerId('Marcos Pereira'),
        make: 'Volkswagen',
        model: 'Nivus',
        year: 2024,
        plate: 'ABC1D23',
        vin: '9BWZZZ537NP001001',
        currentMileage: 38_500,
      },
      {
        dealerId: prime,
        customerId: customerId('Júlia Ferraz'),
        make: 'Fiat',
        model: 'Pulse',
        year: 2023,
        plate: 'DEF2E34',
        vin: '9BWZZZ537NP001002',
        currentMileage: 51_200,
      },
      {
        dealerId: prime,
        customerId: customerId('Rafael Souza'),
        make: 'Toyota',
        model: 'Corolla',
        year: 2025,
        plate: 'GHI3F45',
        vin: '9BWZZZ537NP001003',
        currentMileage: 12_300,
      },
      {
        dealerId: prime,
        customerId: customerId('Marcos Pereira'),
        make: 'Chevrolet',
        model: 'Onix',
        year: 2022,
        plate: 'JKL4G56',
        vin: '9BWZZZ537NP001004',
        currentMileage: 63_900,
      },
      {
        dealerId: prime,
        customerId: customerId('Júlia Ferraz'),
        make: 'Hyundai',
        model: 'Creta',
        year: 2024,
        plate: 'MNO5H67',
        vin: '9BWZZZ537NP001005',
        currentMileage: 27_400,
      },
      {
        dealerId: outro,
        make: 'Renault',
        model: 'Kwid',
        year: 2024,
        plate: 'XYZ9Z99',
        vin: '9BWZZZ537NP001006',
        currentMileage: 9_000,
      },
    ])
    .returning({ id: vehicles.id, vin: vehicles.vin })
  const vehicleId = (vin: string): string => {
    const id = vehicleRows.find((v) => v.vin === vin)?.id
    if (!id) throw new Error(`Seed missing vehicle ${vin}`)
    return id
  }
  const v1 = vehicleId('9BWZZZ537NP001001')
  const v2 = vehicleId('9BWZZZ537NP001002')
  const v3 = vehicleId('9BWZZZ537NP001003')
  const v5 = vehicleId('9BWZZZ537NP001005')

  // ── Templates (Prime Auto) ──
  const templateRows = await db
    .insert(serviceTemplates)
    .values([
      {
        dealerId: prime,
        name: 'Powertrain warranty 3y/60k',
        description: 'Half-yearly service: oil, filter, inspection.',
      },
    ])
    .returning({ id: serviceTemplates.id })
  const templateId = templateRows.at(0)?.id
  if (!templateId) throw new Error('Seed missing template')

  const templateOps = (extra: { name: string; category: ServiceCategory }[]) => [
    {
      name: 'Engine oil change',
      category: 'fluids' as const,
      partNumber: null,
      quantity: 1,
      notes: null,
    },
    {
      name: 'Oil filter replacement',
      category: 'filters' as const,
      partNumber: null,
      quantity: 1,
      notes: null,
    },
    ...extra.map((e) => ({ ...e, partNumber: null, quantity: 1, notes: null })),
  ]

  await db.insert(serviceTemplateItems).values([
    {
      templateId,
      title: '10,000 km service',
      description: null,
      dueMileage: 10_000,
      dueMonths: 6,
      sortOrder: 0,
      operations: templateOps([{ name: 'General inspection', category: 'inspection' }]),
    },
    {
      templateId,
      title: '20,000 km service',
      description: null,
      dueMileage: 20_000,
      dueMonths: 12,
      sortOrder: 1,
      operations: templateOps([{ name: 'Air filter replacement', category: 'filters' }]),
    },
    {
      templateId,
      title: '30,000 km service',
      description: null,
      dueMileage: 30_000,
      dueMonths: 18,
      sortOrder: 2,
      operations: templateOps([{ name: 'Brake fluid check', category: 'brakes' }]),
    },
    {
      templateId,
      title: '40,000 km service',
      description: null,
      dueMileage: 40_000,
      dueMonths: 24,
      sortOrder: 3,
      operations: templateOps([{ name: 'Tire rotation', category: 'tires' }]),
    },
    {
      templateId,
      title: '50,000 km service',
      description: null,
      dueMileage: 50_000,
      dueMonths: 30,
      sortOrder: 4,
      operations: templateOps([{ name: 'Coolant replacement', category: 'fluids' }]),
    },
  ])

  // ── Plans ──
  const admin = userId('admin@primeauto.com')

  // P1 — V1 from template; items get +10k/6m steps on top of the start values.
  const p1Start = addMonths(new Date().toISOString().slice(0, 10), -18)
  const p1 = (
    await db
      .insert(warrantyPlans)
      .values({
        dealerId: prime,
        vehicleId: v1,
        name: 'Powertrain warranty 3y/60k',
        type: 'dealer_warranty',
        startDate: p1Start,
        endDate: addMonths(p1Start, 36),
        startMileage: 5_000,
        mileageLimit: 65_000,
        deductibleCents: null,
        notes: null,
      })
      .returning({ id: warrantyPlans.id })
  ).at(0)?.id

  // P2 — V3 manual plan, everything upcoming.
  const p2Start = addMonths(new Date().toISOString().slice(0, 10), -1)
  const p2 = (
    await db
      .insert(warrantyPlans)
      .values({
        dealerId: prime,
        vehicleId: v3,
        name: 'Corolla premium cover',
        type: 'extended',
        startDate: p2Start,
        endDate: addMonths(p2Start, 24),
        startMileage: 10_000,
        mileageLimit: 70_000,
        deductibleCents: 50_000,
        notes: 'Sold with the extended warranty package.',
      })
      .returning({ id: warrantyPlans.id })
  ).at(0)?.id

  // P3 — V2 expired plan (past end date).
  const p3Start = addMonths(new Date().toISOString().slice(0, 10), -20)
  const p3 = (
    await db
      .insert(warrantyPlans)
      .values({
        dealerId: prime,
        vehicleId: v2,
        name: 'Pulse maintenance plan',
        type: 'maintenance',
        startDate: p3Start,
        endDate: addMonths(p3Start, 12),
        startMileage: 30_000,
        mileageLimit: 90_000,
        deductibleCents: null,
        notes: null,
      })
      .returning({ id: warrantyPlans.id })
  ).at(0)?.id

  // P4 — V5 expiring soon (end date within 30 days).
  const p4Start = addMonths(new Date().toISOString().slice(0, 10), -2)
  const p4 = (
    await db
      .insert(warrantyPlans)
      .values({
        dealerId: prime,
        vehicleId: v5,
        name: 'Creta dealer warranty',
        type: 'dealer_warranty',
        startDate: p4Start,
        endDate: dayOffset(15),
        startMileage: 24_000,
        mileageLimit: 84_000,
        deductibleCents: null,
        notes: null,
      })
      .returning({ id: warrantyPlans.id })
  ).at(0)?.id

  if (!p1 || !p2 || !p3 || !p4) throw new Error('Seed failed to create plans')

  await db.insert(coveredItems).values([
    { planId: p2, name: 'Engine and components', category: 'engine', notes: null },
    { planId: p2, name: 'Transmission', category: 'transmission', notes: null },
    {
      planId: p2,
      name: 'Electrical system',
      category: 'electrical',
      notes: 'Excludes infotainment',
    },
  ])

  // P1 schedule: dueMileage = start + 10k*n, dueMonths = 6*n.
  const p1Items = await db
    .insert(scheduleItems)
    .values(
      [1, 2, 3, 4, 5].map((n) => ({
        planId: p1,
        title: `${10_000 * n + 5_000} km service`,
        description: null,
        dueMileage: 5_000 + 10_000 * n,
        dueMonths: 6 * n,
        dueDate: null,
        sortOrder: n - 1,
      })),
    )
    .returning({ id: scheduleItems.id, sortOrder: scheduleItems.sortOrder })
  const p1Item = (sortOrder: number): string => {
    const id = p1Items.find((i) => i.sortOrder === sortOrder)?.id
    if (!id) throw new Error('Seed missing schedule item')
    return id
  }
  await db.insert(scheduleOperations).values(
    p1Items.flatMap((item) =>
      templateOps([{ name: 'General inspection', category: 'inspection' }]).map((op) => ({
        scheduleItemId: item.id,
        name: op.name,
        category: op.category as typeof scheduleOperations.$inferInsert.category,
        partNumber: op.partNumber,
        quantity: op.quantity,
        notes: op.notes,
      })),
    ),
  )

  const p4Items = await db
    .insert(scheduleItems)
    .values([
      {
        planId: p4,
        title: '28,000 km service',
        description: null,
        dueMileage: 28_000,
        dueMonths: 12,
        dueDate: null,
        sortOrder: 0,
      },
      {
        planId: p4,
        title: '32,000 km service',
        description: null,
        dueMileage: 32_000,
        dueMonths: 24,
        dueDate: null,
        sortOrder: 1,
      },
    ])
    .returning({ id: scheduleItems.id, sortOrder: scheduleItems.sortOrder })
  await db.insert(scheduleOperations).values(
    p4Items.map((item) => ({
      scheduleItemId: item.id,
      name: 'Engine oil change',
      category: 'fluids' as const,
      partNumber: null,
      quantity: 1,
      notes: null,
    })),
  )

  const p3Items = await db
    .insert(scheduleItems)
    .values([
      {
        planId: p3,
        title: '40,000 km service',
        description: null,
        dueMileage: 40_000,
        dueMonths: 6,
        dueDate: null,
        sortOrder: 0,
      },
    ])
    .returning({ id: scheduleItems.id })
  await db.insert(scheduleOperations).values(
    p3Items.map((item) => ({
      scheduleItemId: item.id,
      name: 'Engine oil change',
      category: 'fluids' as const,
      partNumber: null,
      quantity: 1,
      notes: null,
    })),
  )

  // ── Service orders ──
  const orderRows = await db
    .insert(serviceOrders)
    .values([
      {
        dealerId: prime,
        vehicleId: v1,
        planId: p1,
        scheduleItemId: p1Item(0),
        number: 'OS-00001',
        status: 'completed',
        openedAt: dayOffset(-350),
        completedAt: dayOffset(-348),
        odometer: 15_600,
        notes: null,
        createdBy: admin,
      },
      {
        dealerId: prime,
        vehicleId: v1,
        planId: p1,
        scheduleItemId: p1Item(1),
        number: 'OS-00002',
        status: 'completed',
        openedAt: dayOffset(-190),
        completedAt: dayOffset(-188),
        odometer: 25_800,
        notes: 'Customer reported slight vibration at high speed.',
        createdBy: admin,
      },
      {
        dealerId: prime,
        vehicleId: v1,
        planId: p1,
        scheduleItemId: p1Item(2),
        number: 'OS-00003',
        status: 'in_progress',
        openedAt: dayOffset(-2),
        odometer: 38_400,
        notes: null,
        createdBy: admin,
      },
      {
        dealerId: prime,
        vehicleId: v5,
        planId: p4,
        scheduleItemId: p4Items.find((i) => i.sortOrder === 0)?.id ?? null,
        number: 'OS-00004',
        status: 'scheduled',
        openedAt: dayOffset(-1),
        odometer: null,
        notes: null,
        createdBy: admin,
      },
      {
        dealerId: prime,
        vehicleId: v2,
        planId: p3,
        scheduleItemId: p3Items.at(0)?.id ?? null,
        number: 'OS-00005',
        status: 'completed',
        openedAt: dayOffset(-400),
        completedAt: dayOffset(-399),
        odometer: 41_100,
        notes: null,
        createdBy: admin,
      },
    ])
    .returning({ id: serviceOrders.id, number: serviceOrders.number })
  const orderId = (number: string): string => {
    const id = orderRows.find((o) => o.number === number)?.id
    if (!id) throw new Error(`Seed missing order ${number}`)
    return id
  }

  await db.insert(serviceOrderItems).values([
    ...['Engine oil change', 'Oil filter replacement', 'General inspection'].map((name, index) => ({
      orderId: orderId('OS-00001'),
      name,
      category: (index === 2 ? 'inspection' : index === 1 ? 'filters' : 'fluids') as
        | 'inspection'
        | 'filters'
        | 'fluids',
      partNumber: null,
      quantity: 1,
      done: true,
      notes: null,
    })),
    ...['Engine oil change', 'Oil filter replacement', 'Air filter replacement'].map(
      (name, index) => ({
        orderId: orderId('OS-00002'),
        name,
        category: (index === 2 ? 'filters' : index === 1 ? 'filters' : 'fluids') as
          | 'filters'
          | 'fluids',
        partNumber: null,
        quantity: 1,
        done: true,
        notes: null,
      }),
    ),
    ...['Engine oil change', 'Brake fluid check'].map((name, index) => ({
      orderId: orderId('OS-00003'),
      name,
      category: (index === 1 ? 'brakes' : 'fluids') as 'brakes' | 'fluids',
      partNumber: null,
      quantity: 1,
      done: false,
      notes: null,
    })),
  ])

  // OS-00001 gets its proof document; OS-00002 stays "proof missing" on purpose.
  const invoicePdf = tinyPdf('INVOICE #INV-2026-0088 / Nivus 10,000 km service / Total $180.00')
  const { storagePath, checksum } = await saveDocument(invoicePdf)
  await db.insert(documents).values({
    dealerId: prime,
    vehicleId: v1,
    orderId: orderId('OS-00001'),
    planId: p1,
    type: 'invoice',
    fileName: 'invoice-inv-2026-0088.pdf',
    mimeType: 'application/pdf',
    sizeBytes: invoicePdf.byteLength,
    storagePath,
    checksum,
    uploadedBy: admin,
    aiState: 'unread',
  })

  console.log(
    'Seed complete — Prime Auto (admin/advisor/tech/viewer@primeauto.com · demo1234) + Outro Motors (owner@othermotors.com)',
  )
}

// Allow both `tsx src/seed.ts` and imports from tests.
const isDirectRun = process.argv[1]?.includes('seed')
if (isDirectRun) {
  try {
    await runSeed()
  } catch (error) {
    console.error(error)
    process.exitCode = 1
  } finally {
    await sql.end()
  }
}
