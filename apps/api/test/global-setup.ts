import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

const ADMIN_URL = 'postgres://coverlog:coverlog@localhost:5432/postgres'
const TEST_URL = 'postgres://coverlog:coverlog@localhost:5432/coverlog_test'

export default async function globalSetup(): Promise<void> {
  const admin = postgres(ADMIN_URL, { max: 1 })
  try {
    await admin.unsafe('CREATE DATABASE coverlog_test')
  } catch {
    // already exists
  }
  await admin.end()

  const sql = postgres(TEST_URL, { max: 1 })
  const db = drizzle(sql)
  // Drop both: public (tables) and drizzle (migration bookkeeping), so the
  // migrator always replays from scratch.
  await sql.unsafe(
    'DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public',
  )
  await migrate(db, { migrationsFolder: './drizzle' })
  await sql.end()
}
