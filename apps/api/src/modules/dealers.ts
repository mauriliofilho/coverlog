import { dealerUpdateInput } from '@coverlog/shared'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { type AppEnv, auth, requirePerm } from '../auth/middleware.ts'
import { db } from '../db/client.ts'
import { dealers } from '../db/schema.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'

export const dealerRoutes = new Hono<AppEnv>()

dealerRoutes.use('*', auth)

dealerRoutes.get('/', (c) => {
  const a = c.get('auth')
  return c.json({
    dealer: {
      id: a.dealerId,
      name: a.dealerName,
      locale: a.locale,
      currency: a.currency,
      units: a.units,
      aiEnabled: a.aiEnabled,
      aiMonthlyCostCapCents: a.aiMonthlyCostCapCents,
    },
  })
})

dealerRoutes.patch(
  '/',
  requirePerm('dealer:settings'),
  validate('json', dealerUpdateInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const body = c.req.valid('json')
    const updated = await db
      .update(dealers)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(dealers.id, dealerId))
      .returning()
    const dealer = updated.at(0)
    if (!dealer) throw new ApiError(404, 'not_found')
    return c.json({
      dealer: {
        id: dealer.id,
        name: dealer.name,
        locale: dealer.locale,
        currency: dealer.currency,
        units: dealer.units,
        aiEnabled: dealer.aiEnabled,
        aiMonthlyCostCapCents: dealer.aiMonthlyCostCapCents,
      },
    })
  },
)
