import { and, eq, lt } from 'drizzle-orm'
import { db, claims } from '@workspace/db'

export async function expireStaleClaims(): Promise<number> {
  const expired = await db
    .update(claims)
    .set({ status: 'expired' })
    .where(and(eq(claims.status, 'pledged'), lt(claims.expiresAt, new Date())))
    .returning({ id: claims.id })

  return expired.length
}
