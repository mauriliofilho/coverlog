import type { ServiceRecordDraft, WarrantyPlanDraft } from '@coverlog/shared'
import { addMonths } from '@coverlog/shared'

/**
 * Recorded answers for the simulated provider (AI_PROVIDER=mock). The whole
 * test suite and offline dev run against these — no key, no cost. Values are
 * shaped exactly like the live provider is asked to produce.
 */

export function mockServiceRecordDraft(today: string): ServiceRecordDraft {
  return {
    documentId: '00000000-0000-0000-0000-000000000000',
    docClass: 'invoice',
    vehicleMatch: { strategy: 'vin', vehicleId: null },
    serviceDate: { value: today, confidence: 0.95, quote: `Service date: ${today}` },
    odometer: { value: 35_200, confidence: 0.92, quote: 'Odometer: 35200 km' },
    vin: { value: '9BWZZZ537NP001001', confidence: 0.97, quote: 'VIN 9BWZZZ537NP001001' },
    plate: { value: null, confidence: 0.4, quote: null },
    workshop: { value: 'Auto Center Prime', confidence: 0.9, quote: 'Auto Center Prime Ltda' },
    orderNumber: { value: 'OS-2026-777', confidence: 0.88, quote: 'Order no. OS-2026-777' },
    operations: [
      {
        name: { value: 'Engine oil change', confidence: 0.94, quote: 'Engine oil change' },
        category: 'fluids',
        partNumber: 'OIL-5W30-4L',
        quantity: 1,
        costCents: 9_000,
      },
      {
        name: {
          value: 'Oil filter replacement',
          confidence: 0.93,
          quote: 'Oil filter replacement',
        },
        category: 'filters',
        partNumber: 'FLT-2041',
        quantity: 1,
        costCents: 4_500,
      },
      {
        name: {
          value: 'General inspection',
          confidence: 0.85,
          quote: 'General inspection 20 points',
        },
        category: 'inspection',
        partNumber: null,
        quantity: 1,
        costCents: 2_000,
      },
    ],
    totals: { currency: 'USD', totalCents: 15_500 },
    warnings: [],
  }
}

export function mockWarrantyPlanDraft(today: string): WarrantyPlanDraft {
  return {
    documentIds: [],
    name: { value: 'Extended warranty Gold', confidence: 0.96, quote: 'Extended warranty Gold' },
    type: 'extended',
    period: {
      startDate: { value: today, confidence: 0.9, quote: `Start date ${today}` },
      endDate: {
        value: addMonths(today, 24),
        confidence: 0.88,
        quote: '24 (twenty-four) months from the start date',
      },
    },
    mileage: { start: 12_000, limit: 72_000 },
    deductibleCents: { value: 50_000, confidence: 0.85, quote: 'Deductible USD 500.00' },
    coveredItems: [
      {
        name: 'Engine and components',
        category: 'engine',
        confidence: 0.92,
        quote: 'engine block and components',
      },
      {
        name: 'Transmission',
        category: 'transmission',
        confidence: 0.9,
        quote: 'transmission case',
      },
      {
        name: 'Electrical system',
        category: 'electrical',
        confidence: 0.8,
        quote: 'factory electrical system',
      },
    ],
    schedule: [
      {
        title: {
          value: '10,000 km service',
          confidence: 0.9,
          quote: 'at every 10,000 km or 6 months',
        },
        description: null,
        dueMileage: { value: 10_000, confidence: 0.9, quote: '10,000 km' },
        dueMonths: { value: 6, confidence: 0.88, quote: 'or 6 months' },
        operations: [
          {
            name: 'Engine oil change',
            category: 'fluids',
            partNumber: null,
            quantity: 1,
            notes: null,
          },
          {
            name: 'Oil filter replacement',
            category: 'filters',
            partNumber: null,
            quantity: 1,
            notes: null,
          },
        ],
        confidence: 0.9,
        quote: 'every 10,000 km or 6 months: oil and filter',
      },
      {
        title: {
          value: '20,000 km service',
          confidence: 0.9,
          quote: 'at every 20,000 km or 12 months',
        },
        description: null,
        dueMileage: { value: 20_000, confidence: 0.9, quote: '20,000 km' },
        dueMonths: { value: 12, confidence: 0.85, quote: 'or 12 months' },
        operations: [
          {
            name: 'Engine oil change',
            category: 'fluids',
            partNumber: null,
            quantity: 1,
            notes: null,
          },
          {
            name: 'Air filter replacement',
            category: 'filters',
            partNumber: null,
            quantity: 1,
            notes: null,
          },
        ],
        confidence: 0.88,
        quote: '20,000 km: oil, filter and air filter',
      },
      {
        title: { value: '30,000 km service', confidence: 0.85, quote: 'at every 30,000 km' },
        description: null,
        dueMileage: { value: 30_000, confidence: 0.85, quote: '30,000 km' },
        dueMonths: { value: null, confidence: 0.5, quote: null },
        operations: [
          {
            name: 'Brake fluid check',
            category: 'brakes',
            partNumber: null,
            quantity: 1,
            notes: null,
          },
          { name: 'Tire rotation', category: 'tires', partNumber: null, quantity: 1, notes: null },
        ],
        confidence: 0.82,
        quote: '30,000 km: brake system and tires',
      },
    ],
    warnings: [],
  }
}
