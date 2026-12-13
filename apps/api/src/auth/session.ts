import { createHash, randomBytes } from 'node:crypto'
import type { Currency, Locale, Role, Units } from '@coverlog/shared'
import { and, eq, gt } from 'drizzle-orm'
import { db } from '../db/client.ts'
import { dealers, memberships, sessions, users } from '../db/schema.ts'

const SESSION_DAYS = 30

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000)
  await db.insert(sessions).values({ userId, tokenHash: hashToken(token), expiresAt })
  return { token, expiresAt }
}

export async function destroySession(token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)))
}

/** Everything a scoped request needs: identity + membership + dealer settings. */
export interface AuthInfo {
  userId: string
  name: string
  email: string
  dealerId: string
  dealerName: string
  role: Role
  locale: Locale
  currency: Currency
  units: Units
  aiEnabled: boolean
  aiMonthlyCostCapCents: number | null
}

export async function resolveSession(token: string): Promise<AuthInfo | null> {
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: memberships.role,
      dealerId: dealers.id,
      dealerName: dealers.name,
      locale: dealers.locale,
      currency: dealers.currency,
      units: dealers.units,
      aiEnabled: dealers.aiEnabled,
      aiMonthlyCostCapCents: dealers.aiMonthlyCostCapCents,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .innerJoin(dealers, eq(dealers.id, memberships.dealerId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .orderBy(memberships.createdAt)
    .limit(1)

  const row = rows.at(0)
  if (!row) return null
  return row
}
