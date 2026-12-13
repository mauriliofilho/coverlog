import { z } from 'zod'
import { ALLOWED_UPLOAD_MIME, MAX_UPLOAD_BYTES } from './constants.ts'
import {
  AI_DRAFT_STATUSES,
  AI_DRAFT_TYPES,
  AI_JOB_STATUSES,
  AI_JOB_TYPES,
  CURRENCIES,
  DOC_CLASSES,
  DOCUMENT_TYPES,
  LOCALES,
  ORDER_STATUSES,
  PLAN_TYPES,
  ROLES,
  SERVICE_CATEGORIES,
  UNITS,
  VEHICLE_MATCH_STRATEGIES,
} from './enums.ts'

// ── Primitives ───────────────────────────────────────────────────────────────

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD')
export const uuid = z.uuid()

// ── Auth ─────────────────────────────────────────────────────────────────────

export const loginInput = z.object({
  email: z.email(),
  password: z.string().min(8),
})

export const createUserInput = z.object({
  name: z.string().min(1),
  email: z.email(),
  password: z.string().min(8),
  role: z.enum(ROLES),
})

export const updateUserInput = z.object({
  role: z.enum(ROLES),
})

// ── Dealer ───────────────────────────────────────────────────────────────────

export const dealerUpdateInput = z.object({
  name: z.string().min(1).optional(),
  locale: z.enum(LOCALES).optional(),
  currency: z.enum(CURRENCIES).optional(),
  units: z.enum(UNITS).optional(),
  aiEnabled: z.boolean().optional(),
  aiMonthlyCostCapCents: z.number().int().nonnegative().nullable().optional(),
})

// ── Customer / vehicle ───────────────────────────────────────────────────────

export const customerInput = z.object({
  name: z.string().min(1),
  phone: z.string().nullable(),
  email: z.email().nullable(),
  taxId: z.string().nullable(),
  notes: z.string().nullable(),
})

export const vehicleInput = z.object({
  customerId: uuid.nullable(),
  make: z.string().min(1),
  model: z.string().min(1),
  year: z.number().int().min(1900).max(2100),
  plate: z.string().min(1).nullable(),
  vin: z.string().min(1).nullable(),
  currentMileage: z.number().int().nonnegative(),
})

export const vehicleUpdateInput = vehicleInput.partial()

// ── Plans ────────────────────────────────────────────────────────────────────

export const coveredItemInput = z.object({
  name: z.string().min(1),
  category: z.string().nullable(),
  notes: z.string().nullable(),
})

export const operationInput = z.object({
  name: z.string().min(1),
  category: z.enum(SERVICE_CATEGORIES),
  partNumber: z.string().nullable(),
  quantity: z.number().int().positive(),
  notes: z.string().nullable(),
})

export const scheduleItemInput = z
  .object({
    title: z.string().min(1),
    description: z.string().nullable(),
    dueMileage: z.number().int().nonnegative().nullable(),
    dueMonths: z.number().int().positive().nullable(),
    operations: z.array(operationInput),
  })
  .refine((item) => item.dueMileage !== null || item.dueMonths !== null, {
    message: 'a schedule item needs a due mileage or a due month',
  })

export const planInput = z.object({
  vehicleId: uuid,
  name: z.string().min(1),
  type: z.enum(PLAN_TYPES),
  startDate: isoDate,
  endDate: isoDate.nullable(),
  startMileage: z.number().int().nonnegative(),
  mileageLimit: z.number().int().positive().nullable(),
  deductibleCents: z.number().int().nonnegative().nullable(),
  notes: z.string().nullable(),
  coveredItems: z.array(coveredItemInput),
  schedule: z.array(scheduleItemInput),
})

export const planUpdateInput = planInput
  .omit({ vehicleId: true })
  .partial()
  .extend({ status: z.enum(['active', 'cancelled']).optional() })

export const planFromTemplateInput = z.object({
  vehicleId: uuid,
  templateId: uuid,
  startDate: isoDate,
  startMileage: z.number().int().nonnegative(),
  name: z.string().min(1).optional(),
})

// ── Templates ────────────────────────────────────────────────────────────────

export const templateItemInput = z
  .object({
    title: z.string().min(1),
    description: z.string().nullable(),
    dueMileage: z.number().int().nonnegative().nullable(),
    dueMonths: z.number().int().positive().nullable(),
    operations: z.array(operationInput),
  })
  .refine((item) => item.dueMileage !== null || item.dueMonths !== null, {
    message: 'a schedule item needs a due mileage or a due month',
  })

export const templateInput = z.object({
  name: z.string().min(1),
  description: z.string().nullable(),
  items: z.array(templateItemInput).min(1),
})

// ── Service orders ───────────────────────────────────────────────────────────

export const orderItemInput = z.object({
  name: z.string().min(1),
  category: z.enum(SERVICE_CATEGORIES),
  partNumber: z.string().nullable(),
  quantity: z.number().int().positive(),
  done: z.boolean(),
  notes: z.string().nullable(),
})

export const orderInput = z.object({
  vehicleId: uuid,
  planId: uuid.nullable(),
  scheduleItemId: uuid.nullable(),
  openedAt: isoDate,
  odometer: z.number().int().nonnegative().nullable(),
  notes: z.string().nullable(),
  items: z.array(orderItemInput),
})

export const orderUpdateInput = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  odometer: z.number().int().nonnegative().nullable().optional(),
  notes: z.string().nullable().optional(),
})

export const orderItemUpdateInput = z.object({
  done: z.boolean(),
  notes: z.string().nullable().optional(),
})

export const completeOrderInput = z.object({
  completedAt: isoDate,
  odometer: z.number().int().nonnegative().nullable(),
})

// ── Documents ────────────────────────────────────────────────────────────────

export const documentMetaInput = z.object({
  vehicleId: uuid,
  type: z.enum(DOCUMENT_TYPES),
  orderId: uuid.nullable(),
  planId: uuid.nullable(),
})

export const UPLOAD_MIME = ALLOWED_UPLOAD_MIME
export const UPLOAD_MAX_BYTES = MAX_UPLOAD_BYTES

// ── AI drafts ────────────────────────────────────────────────────────────────

const extractedField = <T extends z.ZodType>(value: T) =>
  z.object({
    value,
    confidence: z.number().min(0).max(1).nullable(),
    quote: z.string().nullable(),
  })

export const serviceRecordDraft = z.object({
  documentId: uuid,
  docClass: z.enum(DOC_CLASSES),
  vehicleMatch: z.object({
    strategy: z.enum(VEHICLE_MATCH_STRATEGIES),
    vehicleId: uuid.nullable(),
  }),
  serviceDate: extractedField(isoDate.nullable()),
  odometer: extractedField(z.number().int().nonnegative().nullable()),
  vin: extractedField(z.string().nullable()),
  plate: extractedField(z.string().nullable()),
  workshop: extractedField(z.string().nullable()),
  orderNumber: extractedField(z.string().nullable()),
  operations: z.array(
    z.object({
      name: extractedField(z.string()),
      category: z.enum(SERVICE_CATEGORIES).nullable(),
      partNumber: z.string().nullable(),
      quantity: z.number().int().positive().nullable(),
      costCents: z.number().int().nonnegative().nullable(),
    }),
  ),
  totals: z.object({
    currency: z.string().length(3).nullable(),
    totalCents: z.number().int().nonnegative().nullable(),
  }),
  warnings: z.array(z.string()),
})

/** What the AI fills in — system fields (documentId, vehicleMatch) are
 * injected by the API handler, so the model is not asked for them. */
export const aiServiceRecordDraft = serviceRecordDraft.omit({
  documentId: true,
  vehicleMatch: true,
})

export type AiServiceRecordDraft = z.infer<typeof aiServiceRecordDraft>

export type ServiceRecordDraft = z.infer<typeof serviceRecordDraft>

export const warrantyPlanDraft = z.object({
  documentIds: z.array(uuid).min(1),
  name: extractedField(z.string()),
  type: z.enum(PLAN_TYPES),
  period: z.object({
    startDate: extractedField(isoDate),
    endDate: extractedField(isoDate.nullable()),
  }),
  mileage: z.object({
    start: z.number().int().nonnegative(),
    limit: z.number().int().positive().nullable(),
  }),
  deductibleCents: extractedField(z.number().int().nonnegative().nullable()),
  coveredItems: z.array(
    z.object({
      name: z.string().min(1),
      category: z.string().nullable(),
      confidence: z.number().min(0).max(1).nullable(),
      quote: z.string().nullable(),
    }),
  ),
  schedule: z.array(
    z.object({
      title: extractedField(z.string()),
      description: z.string().nullable(),
      dueMileage: extractedField(z.number().int().nonnegative().nullable()),
      dueMonths: extractedField(z.number().int().positive().nullable()),
      operations: z.array(operationInput),
      confidence: z.number().min(0).max(1).nullable(),
      quote: z.string().nullable(),
    }),
  ),
  warnings: z.array(z.string()),
})

export type WarrantyPlanDraft = z.infer<typeof warrantyPlanDraft>

export const draftPayloadSchema = z.union([serviceRecordDraft, warrantyPlanDraft])

export const approveDraftInput = z.object({
  payload: z.record(z.string(), z.unknown()),
})

export const extractInput = z.object({
  documentIds: z.array(uuid).min(1),
})

export const planExtractInput = z.object({
  vehicleId: uuid,
  documentIds: z.array(uuid).min(1),
  startDate: isoDate,
  startMileage: z.number().int().nonnegative(),
})

export const aiJobFields = {
  type: z.enum(AI_JOB_TYPES),
  status: z.enum(AI_JOB_STATUSES),
}

export const aiDraftFields = {
  type: z.enum(AI_DRAFT_TYPES),
  status: z.enum(AI_DRAFT_STATUSES),
}

// ── Assistant ────────────────────────────────────────────────────────────────

export const createThreadInput = z.object({
  title: z.string().min(1).optional(),
  contextVehicleId: uuid.nullable().optional(),
  contextOrderId: uuid.nullable().optional(),
})

// UIMessage[] from the AI SDK is validated loosely here and shaped server-side.
export const sendMessageInput = z.object({
  messages: z.array(z.unknown()).min(1),
})

// ── Dashboard ────────────────────────────────────────────────────────────────

export const dashboardItem = z.object({
  vehicleId: uuid,
  planId: uuid,
  planName: z.string(),
  plate: z.string().nullable(),
  make: z.string(),
  model: z.string(),
  customerName: z.string().nullable(),
  title: z.string(),
  dueDate: isoDate.nullable(),
  dueMileage: z.number().int().nonnegative().nullable(),
  status: z.enum(['completed', 'overdue', 'due_soon', 'upcoming']),
})

export type DashboardItem = z.infer<typeof dashboardItem>

export const dashboardSummary = z.object({
  vehiclesUnderCover: z.number().int().nonnegative(),
  dueSoon: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),
  proofMissing: z.number().int().nonnegative(),
  plansExpiring: z.number().int().nonnegative(),
  upcoming: z.array(dashboardItem),
  overdueList: z.array(dashboardItem),
})

export type DashboardSummary = z.infer<typeof dashboardSummary>
