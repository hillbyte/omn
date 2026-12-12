import crypto from 'node:crypto'
import type { Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { and, eq, isNull, gt } from 'drizzle-orm'
import { db, sessions, users } from '@workspace/db'
import { config } from '../config'

const WEB_COOKIE = 'omn_web_session'
const ADMIN_COOKIE = 'omn_admin_session'
export const JUDGE_DEMO_ADMIN_EMAIL = 'judge-admin@openmasjidnetwork.org'

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const derived = crypto.scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  if (derived.length !== expected.length) return false
  return crypto.timingSafeEqual(derived, expected)
}

export function hashToken(rawToken: string): string {
  return crypto.createHmac('sha256', config.SESSION_SECRET).update(rawToken).digest('hex')
}

export async function createSession(
  c: Context,
  userId: string,
  audience: 'web' | 'admin',
  mfaVerified: boolean,
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashToken(rawToken)
  const ttlMs = audience === 'admin' ? 4 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000
  const expiresAt = new Date(Date.now() + ttlMs)

  await db.insert(sessions).values({
    userId,
    tokenHash,
    audience,
    mfaVerified,
    expiresAt,
  })

  const cookieName = audience === 'admin' ? ADMIN_COOKIE : WEB_COOKIE
  setCookie(c, cookieName, rawToken, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: config.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(ttlMs / 1000),
  })

  return rawToken
}

export async function clearSession(c: Context, audience: 'web' | 'admin') {
  const cookieName = audience === 'admin' ? ADMIN_COOKIE : WEB_COOKIE
  const rawToken = getCookie(c, cookieName)
  if (rawToken) {
    const tokenHash = hashToken(rawToken)
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.tokenHash, tokenHash))
  }
  deleteCookie(c, cookieName, { path: '/' })
}

export interface AuthSession {
  sessionId: string
  userId: string
  email: string
  name: string
  role: string
  audience: 'web' | 'admin'
  mfaVerified: boolean
}

export async function getSession(
  c: Context,
  audience: 'web' | 'admin',
): Promise<AuthSession | null> {
  const cookieName = audience === 'admin' ? ADMIN_COOKIE : WEB_COOKIE
  const authHeader = c.req.header('authorization')
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined
  const rawToken = getCookie(c, cookieName) ?? bearer
  if (!rawToken) return null

  const tokenHash = hashToken(rawToken)
  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      audience: sessions.audience,
      mfaVerified: sessions.mfaVerified,
      suspendedAt: users.suspendedAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        eq(sessions.audience, audience),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1)

  const row = rows[0]
  if (!row || row.suspendedAt) return null
  if (row.email === JUDGE_DEMO_ADMIN_EMAIL && config.DEMO_ADMIN_LOGIN_ENABLED !== 'true') return null

  return {
    sessionId: row.sessionId,
    userId: row.userId,
    email: row.email,
    name: row.name,
    role: row.role,
    audience: row.audience as 'web' | 'admin',
    mfaVerified: row.mfaVerified,
  }
}
