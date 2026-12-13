import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { env } from './env.ts'
import { handleApiError } from './http/errors.ts'
// Side-effect import: registers the AI job handlers.
import './ai/handlers.ts'
import { aiRoutes } from './modules/ai.ts'
import { assistantRoutes } from './modules/assistant.ts'
import { authRoutes } from './modules/auth.ts'
import { customerRoutes } from './modules/customers.ts'
import { dashboardRoutes } from './modules/dashboard.ts'
import { dealerRoutes } from './modules/dealers.ts'
import { documentRoutes } from './modules/documents.ts'
import { orderRoutes } from './modules/orders.ts'
import { planRoutes } from './modules/plans.ts'
import { teamRoutes } from './modules/team.ts'
import { templateRoutes } from './modules/templates.ts'
import { vehicleRoutes } from './modules/vehicles.ts'

const app = new Hono()

app.use('/api/*', cors({ origin: env.WEB_ORIGIN, credentials: true }))
app.onError(handleApiError)

app.get('/api/health', (c) => c.json({ ok: true, name: 'coverlog-api' }))

const routes = app
  .route('/api/auth', authRoutes)
  .route('/api/dealer', dealerRoutes)
  .route('/api/team', teamRoutes)
  .route('/api/customers', customerRoutes)
  .route('/api/vehicles', vehicleRoutes)
  .route('/api/plans', planRoutes)
  .route('/api/templates', templateRoutes)
  .route('/api/orders', orderRoutes)
  .route('/api/documents', documentRoutes)
  .route('/api/dashboard', dashboardRoutes)
  .route('/api/ai', aiRoutes)
  .route('/api/assistant', assistantRoutes)

export type AppType = typeof routes
export default app
