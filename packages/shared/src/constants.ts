export const DUE_SOON_DAYS = 30
export const DUE_SOON_KM = 1500
export const DUE_SOON_MI = 900
export const EXPIRING_DAYS = 30

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024

export const ALLOWED_UPLOAD_MIME = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const

export const DEFAULT_AI_COST_CAP_USD = 25

// Rough per-model cost estimates for the usage meter (USD per 1M tokens).
export const EST_COST_PER_MTOK = { input: 3, output: 15 } as const
