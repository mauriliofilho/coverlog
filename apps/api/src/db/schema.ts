import type { operationInput } from '@coverlog/shared'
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
  PLAN_STATUSES,
  PLAN_TYPES,
  ROLES,
  SERVICE_CATEGORIES,
  UNITS,
} from '@coverlog/shared'
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { z } from 'zod'

// ── Enums ────────────────────────────────────────────────────────────────────

export const localeEnum = pgEnum('locale', LOCALES)
export const currencyEnum = pgEnum('currency', CURRENCIES)
export const unitsEnum = pgEnum('units', UNITS)
export const roleEnum = pgEnum('role', ROLES)
export const serviceCategoryEnum = pgEnum('service_category', SERVICE_CATEGORIES)
export const planTypeEnum = pgEnum('plan_type', PLAN_TYPES)
export const planStatusEnum = pgEnum('plan_status', PLAN_STATUSES)
export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES)
export const documentTypeEnum = pgEnum('document_type', DOCUMENT_TYPES)
export const docClassEnum = pgEnum('doc_class', DOC_CLASSES)
export const aiJobTypeEnum = pgEnum('ai_job_type', AI_JOB_TYPES)
export const aiJobStatusEnum = pgEnum('ai_job_status', AI_JOB_STATUSES)
export const aiDraftTypeEnum = pgEnum('ai_draft_type', AI_DRAFT_TYPES)
export const aiDraftStatusEnum = pgEnum('ai_draft_status', AI_DRAFT_STATUSES)
export const aiPurposeEnum = pgEnum('ai_purpose', ['extract', 'plan', 'assistant'])
export const aiStateEnum = pgEnum('ai_state', ['unread', 'queued', 'read', 'failed'])

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}

// ── Tenancy & auth ───────────────────────────────────────────────────────────

export const dealers = pgTable('dealer', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  locale: localeEnum('locale').notNull().default('en'),
  currency: currencyEnum('currency').notNull().default('USD'),
  units: unitsEnum('units').notNull().default('km'),
  aiEnabled: boolean('ai_enabled').notNull().default(false),
  aiMonthlyCostCapCents: integer('ai_monthly_cost_cap_cents'),
  ...timestamps,
})

export const users = pgTable('user', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  ...timestamps,
})

export const memberships = pgTable(
  'membership',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dealerId: uuid('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: roleEnum('role').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('membership_dealer_user_uq').on(t.dealerId, t.userId)],
)

export const sessions = pgTable('session', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

// ── Customers & vehicles ─────────────────────────────────────────────────────

export const customers = pgTable('customer', {
  id: uuid('id').primaryKey().defaultRandom(),
  dealerId: uuid('dealer_id')
    .notNull()
    .references(() => dealers.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phone: text('phone'),
  email: text('email'),
  taxId: text('tax_id'),
  notes: text('notes'),
  ...timestamps,
})

export const vehicles = pgTable(
  'vehicle',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dealerId: uuid('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    make: text('make').notNull(),
    model: text('model').notNull(),
    year: integer('year').notNull(),
    plate: text('plate'),
    vin: text('vin'),
    currentMileage: integer('current_mileage').notNull().default(0),
    soldAt: date('sold_at', { mode: 'string' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('vehicle_dealer_plate_uq').on(t.dealerId, t.plate),
    uniqueIndex('vehicle_dealer_vin_uq').on(t.dealerId, t.vin),
    index('vehicle_dealer_idx').on(t.dealerId),
  ],
)

// ── Warranty plans ───────────────────────────────────────────────────────────

export const warrantyPlans = pgTable(
  'warranty_plan',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dealerId: uuid('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'cascade' }),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: planTypeEnum('type').notNull(),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }),
    startMileage: integer('start_mileage').notNull(),
    mileageLimit: integer('mileage_limit'),
    deductibleCents: integer('deductible_cents'),
    notes: text('notes'),
    status: planStatusEnum('status').notNull().default('active'),
    ...timestamps,
  },
  (t) => [index('plan_dealer_vehicle_idx').on(t.dealerId, t.vehicleId)],
)

export const coveredItems = pgTable('covered_item', {
  id: uuid('id').primaryKey().defaultRandom(),
  planId: uuid('plan_id')
    .notNull()
    .references(() => warrantyPlans.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  category: text('category'),
  notes: text('notes'),
})

export const scheduleItems = pgTable(
  'schedule_item',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => warrantyPlans.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    dueMileage: integer('due_mileage'),
    dueMonths: integer('due_months'),
    dueDate: date('due_date', { mode: 'string' }),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('schedule_item_plan_idx').on(t.planId)],
)

export const scheduleOperations = pgTable('schedule_operation', {
  id: uuid('id').primaryKey().defaultRandom(),
  scheduleItemId: uuid('schedule_item_id')
    .notNull()
    .references(() => scheduleItems.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  category: serviceCategoryEnum('category').notNull(),
  partNumber: text('part_number'),
  quantity: integer('quantity').notNull().default(1),
  notes: text('notes'),
})

// ── Templates ────────────────────────────────────────────────────────────────

export type TemplateOperation = z.infer<typeof operationInput>

export const serviceTemplates = pgTable('service_template', {
  id: uuid('id').primaryKey().defaultRandom(),
  dealerId: uuid('dealer_id')
    .notNull()
    .references(() => dealers.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  ...timestamps,
})

export const serviceTemplateItems = pgTable('service_template_item', {
  id: uuid('id').primaryKey().defaultRandom(),
  templateId: uuid('template_id')
    .notNull()
    .references(() => serviceTemplates.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  dueMileage: integer('due_mileage'),
  dueMonths: integer('due_months'),
  sortOrder: integer('sort_order').notNull().default(0),
  operations: jsonb('operations').$type<TemplateOperation[]>().notNull().default([]),
})

// ── Service orders ───────────────────────────────────────────────────────────

export const serviceOrders = pgTable(
  'service_order',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dealerId: uuid('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'cascade' }),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    planId: uuid('plan_id').references(() => warrantyPlans.id, { onDelete: 'set null' }),
    scheduleItemId: uuid('schedule_item_id').references(() => scheduleItems.id, {
      onDelete: 'set null',
    }),
    number: text('number').notNull(),
    status: orderStatusEnum('status').notNull().default('scheduled'),
    openedAt: date('opened_at', { mode: 'string' }).notNull(),
    completedAt: date('completed_at', { mode: 'string' }),
    odometer: integer('odometer'),
    notes: text('notes'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('service_order_dealer_number_uq').on(t.dealerId, t.number),
    index('service_order_dealer_vehicle_idx').on(t.dealerId, t.vehicleId),
  ],
)

export const serviceOrderItems = pgTable('service_order_item', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => serviceOrders.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  category: serviceCategoryEnum('category').notNull(),
  partNumber: text('part_number'),
  quantity: integer('quantity').notNull().default(1),
  done: boolean('done').notNull().default(false),
  notes: text('notes'),
})

// ── Documents ────────────────────────────────────────────────────────────────

export const documents = pgTable(
  'document',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dealerId: uuid('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'cascade' }),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id').references(() => serviceOrders.id, { onDelete: 'set null' }),
    planId: uuid('plan_id').references(() => warrantyPlans.id, { onDelete: 'set null' }),
    type: documentTypeEnum('type').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    storagePath: text('storage_path').notNull(),
    checksum: text('checksum').notNull(),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    aiState: aiStateEnum('ai_state').notNull().default('unread'),
    ...timestamps,
  },
  (t) => [index('document_dealer_vehicle_idx').on(t.dealerId, t.vehicleId)],
)

// ── AI platform ──────────────────────────────────────────────────────────────

export const aiJobs = pgTable(
  'ai_job',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dealerId: uuid('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: aiJobTypeEnum('type').notNull(),
    status: aiJobStatusEnum('status').notNull().default('queued'),
    documentIds: jsonb('document_ids').$type<string[]>().notNull().default([]),
    context: jsonb('context').$type<Record<string, unknown>>(),
    error: text('error'),
    draftId: uuid('draft_id'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('ai_job_dealer_idx').on(t.dealerId, t.status)],
)

export const aiDrafts = pgTable('ai_draft', {
  id: uuid('id').primaryKey().defaultRandom(),
  dealerId: uuid('dealer_id')
    .notNull()
    .references(() => dealers.id, { onDelete: 'cascade' }),
  jobId: uuid('job_id')
    .notNull()
    .references(() => aiJobs.id, { onDelete: 'cascade' }),
  type: aiDraftTypeEnum('type').notNull(),
  status: aiDraftStatusEnum('status').notNull().default('pending'),
  payload: jsonb('payload').$type<unknown>().notNull(),
  warnings: jsonb('warnings').$type<string[]>().notNull().default([]),
  approvedAs: jsonb('approved_as').$type<unknown>(),
  approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
})

export const aiCallLogs = pgTable(
  'ai_call_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dealerId: uuid('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    purpose: aiPurposeEnum('purpose').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    costUsd: numeric('cost_usd', { precision: 12, scale: 4 }).notNull().default('0'),
    latencyMs: integer('latency_ms').notNull().default(0),
    ok: boolean('ok').notNull().default(true),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('ai_call_log_dealer_idx').on(t.dealerId, t.createdAt)],
)

// ── Assistant ────────────────────────────────────────────────────────────────

export const assistantThreads = pgTable('assistant_thread', {
  id: uuid('id').primaryKey().defaultRandom(),
  dealerId: uuid('dealer_id')
    .notNull()
    .references(() => dealers.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title'),
  contextVehicleId: uuid('context_vehicle_id'),
  contextOrderId: uuid('context_order_id'),
  ...timestamps,
})

export const assistantMessages = pgTable(
  'assistant_message',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => assistantThreads.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    parts: jsonb('parts').$type<unknown[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('assistant_message_thread_idx').on(t.threadId, t.createdAt)],
)
