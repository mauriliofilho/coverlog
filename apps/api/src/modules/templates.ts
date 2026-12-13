import { templateInput } from '@coverlog/shared'
import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { type AppEnv, auth, requirePerm } from '../auth/middleware.ts'
import { db } from '../db/client.ts'
import { serviceTemplateItems, serviceTemplates } from '../db/schema.ts'
import { ApiError } from '../http/errors.ts'
import { validate } from '../http/validate.ts'

export const templateRoutes = new Hono<AppEnv>()

templateRoutes.use('*', auth)

templateRoutes.get('/', async (c) => {
  const { dealerId } = c.get('auth')
  const rows = await db
    .select()
    .from(serviceTemplates)
    .where(eq(serviceTemplates.dealerId, dealerId))
    .orderBy(serviceTemplates.name)
  return c.json({ templates: rows })
})

templateRoutes.post(
  '/',
  requirePerm('template:write'),
  validate('json', templateInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const body = c.req.valid('json')
    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(serviceTemplates)
        .values({ dealerId, name: body.name, description: body.description })
        .returning()
      const template = inserted.at(0)
      if (!template) throw new Error('Failed to insert template')
      for (const [index, item] of body.items.entries()) {
        await tx.insert(serviceTemplateItems).values({
          templateId: template.id,
          title: item.title,
          description: item.description,
          dueMileage: item.dueMileage,
          dueMonths: item.dueMonths,
          sortOrder: index,
          operations: item.operations,
        })
      }
      return template
    })
    return c.json({ template: created }, 201 as 200)
  },
)

templateRoutes.get('/:id', async (c) => {
  const { dealerId } = c.get('auth')
  const template = (
    await db
      .select()
      .from(serviceTemplates)
      .where(
        and(eq(serviceTemplates.dealerId, dealerId), eq(serviceTemplates.id, c.req.param('id'))),
      )
      .limit(1)
  ).at(0)
  if (!template) throw new ApiError(404, 'not_found')
  const items = await db
    .select()
    .from(serviceTemplateItems)
    .where(eq(serviceTemplateItems.templateId, template.id))
    .orderBy(serviceTemplateItems.sortOrder)
  return c.json({ template: { ...template, items } })
})

templateRoutes.patch(
  '/:id',
  requirePerm('template:write'),
  validate('json', templateInput),
  async (c) => {
    const { dealerId } = c.get('auth')
    const id = c.req.param('id')
    const body = c.req.valid('json')
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(serviceTemplates)
        .set({ name: body.name, description: body.description, updatedAt: new Date() })
        .where(and(eq(serviceTemplates.dealerId, dealerId), eq(serviceTemplates.id, id)))
        .returning({ id: serviceTemplates.id })
      if (!updated.at(0)) throw new ApiError(404, 'not_found')
      await tx.delete(serviceTemplateItems).where(eq(serviceTemplateItems.templateId, id))
      for (const [index, item] of body.items.entries()) {
        await tx.insert(serviceTemplateItems).values({
          templateId: id,
          title: item.title,
          description: item.description,
          dueMileage: item.dueMileage,
          dueMonths: item.dueMonths,
          sortOrder: index,
          operations: item.operations,
        })
      }
    })
    return c.json({ ok: true })
  },
)

templateRoutes.delete('/:id', requirePerm('template:write'), async (c) => {
  const { dealerId } = c.get('auth')
  const removed = await db
    .delete(serviceTemplates)
    .where(and(eq(serviceTemplates.dealerId, dealerId), eq(serviceTemplates.id, c.req.param('id'))))
    .returning({ id: serviceTemplates.id })
  if (!removed.at(0)) throw new ApiError(404, 'not_found')
  return c.json({ ok: true })
})
