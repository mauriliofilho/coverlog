import { createUserInput, updateUserInput } from '@coverlog/shared'
import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { type AppEnv, auth, requirePerm } from '../auth/middleware.ts'
import { hashPassword } from '../auth/password.ts'
import { db } from '../db/client.ts'
import { memberships, users } from '../db/schema.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'

export const teamRoutes = new Hono<AppEnv>()

teamRoutes.use('*', auth)

teamRoutes.get('/', async (c) => {
  const { dealerId } = c.get('auth')
  const rows = await db
    .select({
      membershipId: memberships.id,
      userId: users.id,
      name: users.name,
      email: users.email,
      role: memberships.role,
      createdAt: memberships.createdAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.dealerId, dealerId))
    .orderBy(memberships.createdAt)
  return c.json({ members: rows })
})

teamRoutes.post('/', requirePerm('team:manage'), validate('json', createUserInput), async (c) => {
  const { dealerId } = c.get('auth')
  const body = c.req.valid('json')
  const email = body.email.toLowerCase()

  const existing = (await db.select().from(users).where(eq(users.email, email)).limit(1)).at(0)
  if (existing) {
    const already = (
      await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(and(eq(memberships.dealerId, dealerId), eq(memberships.userId, existing.id)))
        .limit(1)
    ).at(0)
    if (already) throw new ApiError(409, 'email_exists', 'This e-mail is already on the team')
    await db.insert(memberships).values({
      dealerId,
      userId: existing.id,
      role: body.role,
    })
    return c.json({ ok: true, userId: existing.id }, 201 as 200)
  }

  const passwordHash = await hashPassword(body.password)
  const inserted = await db
    .insert(users)
    .values({ name: body.name, email, passwordHash })
    .returning({ id: users.id })
  const userId = inserted.at(0)?.id
  if (!userId) throw new ApiError(500, 'internal')
  await db.insert(memberships).values({ dealerId, userId, role: body.role })
  return c.json({ ok: true, userId }, 201 as 200)
})

teamRoutes.patch(
  '/:userId',
  requirePerm('team:manage'),
  validate('json', updateUserInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const userId = c.req.param('userId')
    const body = c.req.valid('json')
    const updated = await db
      .update(memberships)
      .set({ role: body.role })
      .where(and(eq(memberships.dealerId, dealerId), eq(memberships.userId, userId)))
      .returning({ id: memberships.id })
    if (!updated.at(0)) throw new ApiError(404, 'not_found')
    return c.json({ ok: true })
  },
)

teamRoutes.delete('/:userId', requirePerm('team:manage'), async (c) => {
  const { dealerId } = c.get('auth')
  const userId = c.req.param('userId')
  const removed = await db
    .delete(memberships)
    .where(and(eq(memberships.dealerId, dealerId), eq(memberships.userId, userId)))
    .returning({ id: memberships.id })
  if (!removed.at(0)) throw new ApiError(404, 'not_found')
  return c.json({ ok: true })
})
