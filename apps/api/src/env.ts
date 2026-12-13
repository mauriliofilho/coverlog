import { readFileSync } from 'node:fs'
import { z } from 'zod'

// Minimal .env loader (root .env first, then local). Existing process env wins,
// so tests and the shell can override anything.
function loadDotEnv(): void {
  const candidates = ['../../.env', '.env']
  for (const path of candidates) {
    let raw: string
    try {
      raw = readFileSync(new URL(path, `file://${process.cwd()}/`), 'utf8')
    } catch {
      continue
    }
    for (const line of raw.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq <= 0) continue
      const key = trimmed.slice(0, eq).trim()
      let value = trimmed.slice(eq + 1).trim()
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      if (key in process.env === false) process.env[key] = value
    }
  }
}
loadDotEnv()

const envSchema = z.object({
  DATABASE_URL: z.string().default('postgres://coverlog:coverlog@localhost:5432/coverlog'),
  API_PORT: z.coerce.number().int().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  STORAGE_DIR: z.string().default('./data/documents'),
  AI_PROVIDER: z.enum(['anthropic', 'openrouter', 'mock']).default('anthropic'),
  AI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().optional(),
  AI_BASE_URL: z.string().optional(),
  AI_MONTHLY_COST_CAP_USD: z.coerce.number().default(25),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
})

const parsed = envSchema.safeParse(process.env)
if (!parsed.success) {
  console.error('Invalid environment:', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data
export const isProd = env.NODE_ENV === 'production'
