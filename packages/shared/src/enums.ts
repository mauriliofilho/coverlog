// Canonical enum values shared by API, web and mobile.

export const LOCALES = ['en', 'pt-BR'] as const
export type Locale = (typeof LOCALES)[number]

export const CURRENCIES = ['USD', 'BRL'] as const
export type Currency = (typeof CURRENCIES)[number]

export const UNITS = ['km', 'mi'] as const
export type Units = (typeof UNITS)[number]

export const ROLES = ['ADMIN', 'ADVISOR', 'TECHNICIAN', 'VIEWER'] as const
export type Role = (typeof ROLES)[number]

export const SERVICE_CATEGORIES = [
  'engine',
  'transmission',
  'brakes',
  'suspension',
  'steering',
  'electrical',
  'climate',
  'body',
  'inspection',
  'fluids',
  'filters',
  'tires',
  'other',
] as const
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number]

export const PLAN_TYPES = ['dealer_warranty', 'extended', 'maintenance'] as const
export type PlanType = (typeof PLAN_TYPES)[number]

export const PLAN_STATUSES = ['active', 'cancelled'] as const
export type PlanStatus = (typeof PLAN_STATUSES)[number]

export const ORDER_STATUSES = ['scheduled', 'in_progress', 'completed', 'cancelled'] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const DOCUMENT_TYPES = [
  'warranty_contract',
  'service_order',
  'invoice',
  'inspection_report',
  'photo',
  'receipt',
  'other',
] as const
export type DocumentType = (typeof DOCUMENT_TYPES)[number]

export const DOC_CLASSES = ['service_order', 'invoice', 'inspection_report', 'other'] as const
export type DocClass = (typeof DOC_CLASSES)[number]

export const AI_JOB_TYPES = ['extract_service_record', 'build_plan'] as const
export type AiJobType = (typeof AI_JOB_TYPES)[number]

export const AI_JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed'] as const
export type AiJobStatus = (typeof AI_JOB_STATUSES)[number]

export const AI_DRAFT_TYPES = ['service_record', 'warranty_plan'] as const
export type AiDraftType = (typeof AI_DRAFT_TYPES)[number]

export const AI_DRAFT_STATUSES = ['pending', 'approved', 'rejected'] as const
export type AiDraftStatus = (typeof AI_DRAFT_STATUSES)[number]

export const VEHICLE_MATCH_STRATEGIES = ['vin', 'plate', 'upload_context'] as const
export type VehicleMatchStrategy = (typeof VEHICLE_MATCH_STRATEGIES)[number]
