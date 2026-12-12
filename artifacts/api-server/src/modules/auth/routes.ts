import { Hono } from 'hono'
import { z } from 'zod'
import { and, eq } from 'drizzle-orm'
import { db, users, sessions, masjidMembers, masjidInvitations, masjids } from '@workspace/db'
import { ok, fail } from '../../lib/response'
import { config } from '../../config'
import {
  hashPassword,
  verifyPassword,
  createSession,
  clearSession,
  getSession,
  JUDGE_DEMO_ADMIN_EMAIL,
} from '../../lib/auth'

const registerSchema = z.object({
  email: z.string().email().max(255),
  name: z.string().min(2).max(160),
  password: z.string().min(8).max(128),
})

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  audience: z.enum(['web', 'admin']).default('web'),
})

const mfaSchema = z.object({
  code: z.string().min(4).max(12),
})

export function registerAuthRoutes(app: Hono) {
  app.post('/v1/auth/register', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = registerSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid registration details.', 400, parsed.error.flatten())
    }

    const email = parsed.data.email.toLowerCase().trim()
    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1)
    if (existing) {
      return fail(c, 'EMAIL_EXISTS', 'An account with this email already exists.', 409)
    }

    const [created] = await db
      .insert(users)
      .values({
        email,
        name: parsed.data.name.trim(),
        passwordHash: hashPassword(parsed.data.password),
        role: 'member',
        emailVerifiedAt: new Date(),
      })
      .returning()

    await createSession(c, created.id, 'web', false)

    return ok(
      c,
      {
        user: {
          id: created.id,
          email: created.email,
          name: created.name,
          role: created.role,
          emailVerified: true,
        },
      },
      201,
    )
  })

  app.post('/v1/auth/login', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = loginSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Provide email and password.', 400)
    }

    const email = parsed.data.email.toLowerCase().trim()
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return fail(c, 'INVALID_CREDENTIALS', 'Incorrect email or password.', 401)
    }
    if (user.suspendedAt) {
      return fail(c, 'ACCOUNT_SUSPENDED', 'This account is suspended.', 403)
    }
    if (
      parsed.data.audience === 'admin' &&
      user.email === JUDGE_DEMO_ADMIN_EMAIL &&
      config.DEMO_ADMIN_LOGIN_ENABLED !== 'true'
    ) {
      return fail(c, 'FORBIDDEN', 'Judge demo admin access is disabled on this deployment.', 403)
    }
    if (parsed.data.audience === 'admin' && user.role !== 'admin') {
      return fail(c, 'FORBIDDEN', 'Staff admin access required.', 403)
    }

    const requiresMfa = parsed.data.audience === 'admin' && user.mfaEnabled
    await createSession(c, user.id, parsed.data.audience, !requiresMfa)

    return ok(c, {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        audience: parsed.data.audience,
        mfaVerified: !requiresMfa,
        requiresMfa,
      },
    })
  })

  app.post('/v1/auth/admin/mfa', async (c) => {
    const session = await getSession(c, 'admin')
    if (!session) {
      return fail(c, 'UNAUTHORIZED', 'Sign in to the admin console first.', 401)
    }

    const body = await c.req.json().catch(() => null)
    const parsed = mfaSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Enter the 6-digit verification code.', 400)
    }

    const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1)
    if (!user?.mfaCode || parsed.data.code.trim() !== user.mfaCode) {
      return fail(c, 'INVALID_MFA', 'Verification code did not match.', 401)
    }

    await db
      .update(sessions)
      .set({ mfaVerified: true })
      .where(eq(sessions.id, session.sessionId))

    return ok(c, { mfaVerified: true })
  })

  app.post('/v1/auth/logout', async (c) => {
    const audience = c.req.query('audience') === 'admin' ? 'admin' : 'web'
    await clearSession(c, audience)
    return ok(c, { signedOut: true })
  })

  app.get('/v1/auth/me', async (c) => {
    const audience = c.req.query('audience') === 'admin' ? 'admin' : 'web'
    const session = await getSession(c, audience)
    if (!session) {
      return ok(c, { user: null, masjids: [], invitations: [] })
    }

    const memberships = await db
      .select({
        masjidId: masjids.id,
        name: masjids.name,
        slug: masjids.slug,
        city: masjids.city,
        status: masjids.status,
        role: masjidMembers.role,
      })
      .from(masjidMembers)
      .innerJoin(masjids, eq(masjidMembers.masjidId, masjids.id))
      .where(eq(masjidMembers.userId, session.userId))

    const invitations = await db
      .select({
        id: masjidInvitations.id,
        masjidId: masjids.id,
        name: masjids.name,
        slug: masjids.slug,
        city: masjids.city,
        invitedAt: masjidInvitations.createdAt,
      })
      .from(masjidInvitations)
      .innerJoin(masjids, eq(masjidInvitations.masjidId, masjids.id))
      .where(
        and(
          eq(masjidInvitations.userId, session.userId),
          eq(masjidInvitations.status, 'pending'),
        ),
      )

    return ok(c, {
      user: {
        id: session.userId,
        email: session.email,
        name: session.name,
        role: session.role,
        audience: session.audience,
        mfaVerified: session.mfaVerified,
      },
      masjids: memberships,
      invitations,
    })
  })
}
