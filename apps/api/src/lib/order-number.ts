import { eq, sql } from 'drizzle-orm'
import { db } from '../db/client.ts'
import { serviceOrders } from '../db/schema.ts'

/** Sequential per-dealer order number: OS-00001, OS-00002, … */
export async function nextOrderNumber(dealerId: string): Promise<string> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(serviceOrders)
    .where(eq(serviceOrders.dealerId, dealerId))
  const count = rows.at(0)?.count ?? 0
  return `OS-${String(count + 1).padStart(5, '0')}`
}
