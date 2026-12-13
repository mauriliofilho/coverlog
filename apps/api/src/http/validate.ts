import { zValidator } from '@hono/zod-validator'
import type { ZodType } from 'zod'
import { handleApiError } from './errors.ts'

/**
 * zValidator wired to our error shape, so both the API responses and the
 * inferred RPC client types stay consistent.
 */
export function validate<T extends ZodType>(target: 'json' | 'query' | 'form', schema: T) {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) return handleApiError(result.error, c)
  })
}
