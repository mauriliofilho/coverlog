import type { Context } from 'hono'
import { ZodError } from 'zod'

/**
 * Error with an HTTP status and a stable `code` the clients map to
 * localized messages (e.g. 'errors.forbidden').
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
  ) {
    super(message ?? code)
    this.name = 'ApiError'
  }
}

export function handleApiError(err: unknown, c: Context): Response {
  if (err instanceof ApiError) {
    return c.json({ error: { code: err.code, message: err.message } }, err.status as 200)
  }
  if (err instanceof ZodError) {
    return c.json(
      {
        error: {
          code: 'validation',
          message: 'Invalid input',
          details: err.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      },
      422 as 200,
    )
  }
  console.error('Unhandled error:', err)
  return c.json({ error: { code: 'internal', message: 'Something went wrong' } }, 500 as 200)
}
