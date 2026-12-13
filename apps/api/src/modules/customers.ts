import { customerInput } from '@coverlog/shared'
import { and, desc, eq, ilike, or } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { type AppEnv, auth, requirePerm } from '../auth/middleware.ts'
import { db } from '../db/client.ts'
import { customers } from '../db/schema.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'

export const customerRoutes = new Hono<AppEnv>()

customerRoutes.use('*', auth)

const listQuery = z.object({ q: z.string().optional() })

customerRoutes.get('/', validate('query', listQuery), async (c) => {
  const { dealerId } = c.get('auth')
  const { q } = c.req.valid('query')
  const where = q
    ? and(
        eq(customers.dealerId, dealerId),
        q
          ? or(
              ilike(customers.name, `%${q}%`),
              ilike(customers.email, `%${q}%`),
              ilike(customers.phone, `%${q}%`),
            )
          : undefined,
      )
    : eq(customers.dealerId, dealerId)
  const rows = await db
    .select()
    .from(customers)
    .where(where)
    .orderBy(desc(customers.createdAt))
    .limit(200)
  return c.json({ customers: rows })
})

customerRoutes.post(
  '/',
  requirePerm('customer:write'),
  validate('json', customerInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const body = c.req.valid('json')
    const inserted = await db
      .insert(customers)
      .values({ dealerId, ...body, email: body.email?.toLowerCase() ?? null })
      .returning()
    return c.json({ customer: inserted.at(0) }, 201 as 200)
  },
)

customerRoutes.get('/:id', async (c) => {
  const { dealerId } = c.get('auth')
  const row = (
    await db
      .select()
      .from(customers)
      .where(and(eq(customers.dealerId, dealerId), eq(customers.id, c.req.param('id'))))
      .limit(1)
  ).at(0)
  if (!row) throw new ApiError(404, 'not_found')
  return c.json({ customer: row })
})

customerRoutes.patch(
  '/:id',
  requirePerm('customer:write'),
  validate('json', customerInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const body = c.req.valid('json')
    const updated = await db
      .update(customers)
      .set({ ...body, email: body.email?.toLowerCase() ?? null, updatedAt: new Date() })
      .where(and(eq(customers.dealerId, dealerId), eq(customers.id, c.req.param('id'))))
      .returning()
    if (!updated.at(0)) throw new ApiError(404, 'not_found')
    return c.json({ customer: updated.at(0) })
  },
)

customerRoutes.delete('/:id', requirePerm('customer:write'), async (c) => {
  const { dealerId } = c.get('auth')
  const removed = await db
    .delete(customers)
    .where(and(eq(customers.dealerId, dealerId), eq(customers.id, c.req.param('id'))))
    .returning({ id: customers.id })
  if (!removed.at(0)) throw new ApiError(404, 'not_found')
  return c.json({ ok: true })
})
