import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { type AppEnv, auth, endSessionCookie, startSessionCookie } from '../auth/middleware.ts'
import { verifyPassword } from '../auth/password.ts'
import { createSession, destroySession } from '../auth/session.ts'
import { db } from '../db/client.ts'
import { users } from '../db/schema.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'

// Lenient on purpose: wrong passwords shorter than the signup minimum must
// yield 'invalid credentials', not a validation error.
const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
})

const loginAttempts = new Map<string, { count: number; resetAt: number }>()
const WINDOW_MS = 10 * 60_000
const MAX_FAILURES = 8

function failureKey(c: { req: { header(name: string): string | undefined } }): string {
  return c.req.header('x-forwarded-for')?.split(',').at(0)?.trim() ?? 'local'
}

function checkRateLimit(key: string): void {
  const entry = loginAttempts.get(key)
  if (entry && entry.resetAt > Date.now() && entry.count >= MAX_FAILURES) {
    throw new ApiError(429, 'too_many_attempts', 'Too many attempts — try again later')
  }
}

function recordFailure(key: string): void {
  const now = Date.now()
  const entry = loginAttempts.get(key)
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return
  }
  entry.count += 1
}

export const authRoutes = new Hono<AppEnv>()

authRoutes.post('/login', validate('json', loginSchema), async (c) => {
  const key = failureKey(c)
  checkRateLimit(key)

  const body = c.req.valid('json')
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, body.email.toLowerCase()))
    .limit(1)
  const user = rows.at(0)
  const ok = user ? await verifyPassword(body.password, user.passwordHash) : false
  if (!user || !ok) {
    recordFailure(key)
    throw new ApiError(401, 'invalid_credentials', 'Invalid e-mail or password')
  }

  const { token, expiresAt } = await createSession(user.id)
  startSessionCookie(c, token)
  return c.json({
    token,
    expiresAt: expiresAt.toISOString(),
    user: { id: user.id, name: user.name, email: user.email },
  })
})

authRoutes.post('/logout', auth, async (c) => {
  await destroySession(c.get('sessionToken'))
  endSessionCookie(c)
  return c.json({ ok: true })
})

authRoutes.get('/me', auth, (c) => {
  const a = c.get('auth')
  return c.json({
    user: { id: a.userId, name: a.name, email: a.email },
    dealer: {
      id: a.dealerId,
      name: a.dealerName,
      locale: a.locale,
      currency: a.currency,
      units: a.units,
      aiEnabled: a.aiEnabled,
      aiMonthlyCostCapCents: a.aiMonthlyCostCapCents,
    },
    role: a.role,
  })
})
