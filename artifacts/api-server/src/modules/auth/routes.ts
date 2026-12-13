import { Hono } from 'hono'
import { z } from 'zod'
import { randomBytes } from 'node:crypto'
import { isValidPhoneNumber } from 'libphonenumber-js/max'
import { and, desc, eq, gt, isNull, lt } from 'drizzle-orm'
import {
  authActionTokens,
  db,
  users,
  sessions,
  masjidMembers,
  masjidInvitations,
  masjids,
} from '@workspace/db'
import {
  ConfirmAccountPasswordResetBody,
  LoginAccountBody,
  RegisterAccountBody,
  RequestAccountPasswordResetBody,
  ResendAccountVerificationBody,
  VerifyAccountEmailBody,
} from '@workspace/api-zod'
import { ok, fail } from '../../lib/response'
import { config } from '../../config'
import { logger } from '../../lib/logger'
import { escapeEmailHtml, publicAppUrl, sendTransactionalEmail } from '../../lib/email'
import {
  hashPassword,
  verifyPassword,
  createSession,
  clearSession,
  getSession,
  hashToken,
  JUDGE_DEMO_ADMIN_EMAIL,
} from '../../lib/auth'

const mfaSchema = z.object({
  code: z.string().min(4).max(12),
})

type AuthActionPurpose = 'email_verification' | 'password_reset'
type AuthReturnPath = '/account' | '/dashboard'

const verificationTtlMs = 24 * 60 * 60 * 1000
const passwordResetTtlMs = 60 * 60 * 1000
const actionEmailCooldownMs = 60 * 1000

function actionEmailHtml(input: {
  heading: string
  message: string
  buttonLabel: string
  url: string
}): string {
  return `<!doctype html><html><body style="margin:0;background:#f4f6ef;padding:32px;font-family:Arial,sans-serif;color:#123c32"><main style="max-width:560px;margin:auto;background:#fff;border:1px solid #dce5d9;border-radius:18px;padding:32px"><p style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#547468">Open Masjid Network</p><h1 style="font-size:25px">${escapeEmailHtml(input.heading)}</h1><p style="line-height:1.6">${escapeEmailHtml(input.message)}</p><p style="margin:28px 0"><a href="${escapeEmailHtml(input.url)}" style="display:inline-block;background:#124b3c;color:#fff;text-decoration:none;padding:13px 20px;border-radius:10px;font-weight:700">${escapeEmailHtml(input.buttonLabel)}</a></p><p style="font-size:13px;color:#597066">If you did not request this, you can ignore this email.</p></main></body></html>`
}

async function issueActionToken(
  userId: string,
  purpose: AuthActionPurpose,
  ttlMs: number,
): Promise<string | null> {
  const now = new Date()
  const cooldownStart = new Date(now.getTime() - actionEmailCooldownMs)

  return db.transaction(async (tx) => {
    const [lockedUser] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update').limit(1)
    if (!lockedUser) return null
    await tx
      .delete(authActionTokens)
      .where(lt(authActionTokens.expiresAt, new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)))

    const [recent] = await tx
      .select({ id: authActionTokens.id })
      .from(authActionTokens)
      .where(
        and(
          eq(authActionTokens.userId, userId),
          eq(authActionTokens.purpose, purpose),
          gt(authActionTokens.createdAt, cooldownStart),
        ),
      )
      .orderBy(desc(authActionTokens.createdAt))
      .limit(1)
    if (recent) return null

    await tx
      .update(authActionTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(authActionTokens.userId, userId),
          eq(authActionTokens.purpose, purpose),
          isNull(authActionTokens.usedAt),
        ),
      )

    const token = randomBytes(32).toString('base64url')
    await tx.insert(authActionTokens).values({
      userId,
      purpose,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + ttlMs),
    })
    return token
  })
}

async function markActionTokenUsed(token: string): Promise<void> {
  await db
    .update(authActionTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(authActionTokens.tokenHash, hashToken(token)), isNull(authActionTokens.usedAt)))
}

async function sendAccountActionEmail(
  user: { id: string; email: string; name: string },
  purpose: AuthActionPurpose,
  returnTo: AuthReturnPath = '/dashboard',
): Promise<boolean> {
  const isVerification = purpose === 'email_verification'
  const rawToken = await issueActionToken(
    user.id,
    purpose,
    isVerification ? verificationTtlMs : passwordResetTtlMs,
  )
  if (!rawToken) return false

  try {
    const url = publicAppUrl(
      isVerification
        ? `/verify-email?returnTo=${encodeURIComponent(returnTo)}#token=${encodeURIComponent(rawToken)}`
        : `/reset-password?returnTo=${encodeURIComponent(returnTo)}#token=${encodeURIComponent(rawToken)}`,
    )
    const heading = isVerification ? 'Verify your email address' : 'Reset your password'
    const message = isVerification
      ? `Hello ${user.name}, confirm this email address to activate your Open Masjid Network account.`
      : 'Use this secure link to choose a new password for your Open Masjid Network account.'
    const buttonLabel = isVerification ? 'Verify email' : 'Reset password'

    await sendTransactionalEmail({
      to: user.email,
      subject: isVerification ? 'Verify your Open Masjid Network account' : 'Reset your Open Masjid Network password',
      text: `${message}\n\n${url}\n\nThis link expires in ${isVerification ? '24 hours' : '1 hour'}. If you did not request this, ignore this email.`,
      html: actionEmailHtml({ heading, message, buttonLabel, url }),
    })
    return true
  } catch (error) {
    await markActionTokenUsed(rawToken)
    throw error
  }
}

export function registerAuthRoutes(app: Hono) {
  app.post('/v1/auth/register', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = RegisterAccountBody.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid registration details.', 400, parsed.error.flatten())
    }

    const email = parsed.data.email.toLowerCase().trim()
    const phone = parsed.data.phone.trim()
    if (!isValidPhoneNumber(phone)) {
      return fail(c, 'VALIDATION_ERROR', 'Enter a valid phone number with its country code.', 400)
    }
    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1)
    if (existing) {
      return fail(c, 'EMAIL_EXISTS', 'An account with this email already exists.', 409)
    }

    const [created] = await db
      .insert(users)
      .values({
        email,
        name: parsed.data.name.trim(),
        phone,
        passwordHash: hashPassword(parsed.data.password),
        role: 'member',
      })
      .onConflictDoNothing({ target: users.email })
      .returning()
    if (!created) {
      return fail(c, 'EMAIL_EXISTS', 'An account with this email already exists.', 409)
    }

    let emailSent = false
    try {
      emailSent = await sendAccountActionEmail(created, 'email_verification', parsed.data.returnTo)
    } catch (error) {
      logger.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Registration verification email was not sent')
    }

    return ok(
      c,
      {
        user: {
          id: created.id,
          email: created.email,
          name: created.name,
          role: created.role,
          emailVerified: false,
        },
        emailSent,
      },
      201,
    )
  })

  app.post('/v1/auth/verify-email', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = VerifyAccountEmailBody.safeParse(body)
    if (!parsed.success) return fail(c, 'INVALID_OR_EXPIRED_TOKEN', 'This verification link is invalid or expired.', 400)

    const now = new Date()
    const [token] = await db
      .select()
      .from(authActionTokens)
      .where(
        and(
          eq(authActionTokens.tokenHash, hashToken(parsed.data.token)),
          eq(authActionTokens.purpose, 'email_verification'),
          isNull(authActionTokens.usedAt),
          gt(authActionTokens.expiresAt, now),
        ),
      )
      .limit(1)
    if (!token) {
      return fail(c, 'INVALID_OR_EXPIRED_TOKEN', 'This verification link is invalid or expired.', 400)
    }

    await db.transaction(async (tx) => {
      const [lockedToken] = await tx
        .select()
        .from(authActionTokens)
        .where(eq(authActionTokens.id, token.id))
        .for('update')
        .limit(1)
      if (!lockedToken || lockedToken.usedAt || lockedToken.expiresAt <= now) return
      await tx.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, lockedToken.userId))
      await tx.update(authActionTokens).set({ usedAt: now }).where(eq(authActionTokens.id, lockedToken.id))
    })

    const [updatedToken] = await db
      .select({ usedAt: authActionTokens.usedAt })
      .from(authActionTokens)
      .where(eq(authActionTokens.id, token.id))
      .limit(1)
    if (!updatedToken?.usedAt) {
      return fail(c, 'INVALID_OR_EXPIRED_TOKEN', 'This verification link is invalid or expired.', 400)
    }
    return ok(c, { verified: true })
  })

  app.post('/v1/auth/resend-verification', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = ResendAccountVerificationBody.safeParse(body)
    if (!parsed.success) return fail(c, 'VALIDATION_ERROR', 'Enter a valid email address.', 400)

    const email = parsed.data.email.toLowerCase().trim()
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
    if (user && !user.emailVerifiedAt && !user.suspendedAt) {
      try {
        await sendAccountActionEmail(user, 'email_verification', parsed.data.returnTo)
      } catch (error) {
        logger.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Verification resend email was not sent')
      }
    }
    return ok(c, { accepted: true })
  })

  app.post('/v1/auth/request-password-reset', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = RequestAccountPasswordResetBody.safeParse(body)
    if (!parsed.success) return fail(c, 'VALIDATION_ERROR', 'Enter a valid email address.', 400)

    const email = parsed.data.email.toLowerCase().trim()
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
    if (user?.emailVerifiedAt && !user.suspendedAt) {
      try {
        await sendAccountActionEmail(user, 'password_reset', parsed.data.returnTo)
      } catch (error) {
        logger.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Password reset email was not sent')
      }
    }
    return ok(c, { accepted: true })
  })

  app.post('/v1/auth/confirm-password-reset', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = ConfirmAccountPasswordResetBody.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Choose a password with at least 8 characters and use a valid reset link.', 400)
    }

    const now = new Date()
    const [token] = await db
      .select()
      .from(authActionTokens)
      .where(
        and(
          eq(authActionTokens.tokenHash, hashToken(parsed.data.token)),
          eq(authActionTokens.purpose, 'password_reset'),
          isNull(authActionTokens.usedAt),
          gt(authActionTokens.expiresAt, now),
        ),
      )
      .limit(1)
    if (!token) {
      return fail(c, 'INVALID_OR_EXPIRED_TOKEN', 'This password reset link is invalid or expired.', 400)
    }

    let reset = false
    await db.transaction(async (tx) => {
      const [lockedToken] = await tx
        .select()
        .from(authActionTokens)
        .where(eq(authActionTokens.id, token.id))
        .for('update')
        .limit(1)
      if (!lockedToken || lockedToken.usedAt || lockedToken.expiresAt <= now) return

      await tx
        .update(users)
        .set({ passwordHash: hashPassword(parsed.data.password) })
        .where(eq(users.id, lockedToken.userId))
      await tx
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.userId, lockedToken.userId), isNull(sessions.revokedAt)))
      await tx
        .update(authActionTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(authActionTokens.userId, lockedToken.userId),
            eq(authActionTokens.purpose, 'password_reset'),
            isNull(authActionTokens.usedAt),
          ),
        )
      reset = true
    })

    if (!reset) return fail(c, 'INVALID_OR_EXPIRED_TOKEN', 'This password reset link is invalid or expired.', 400)
    return ok(c, { reset: true })
  })

  app.post('/v1/auth/login', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = LoginAccountBody.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Provide email and password.', 400)
    }

    const email = parsed.data.email.toLowerCase().trim()
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return fail(c, 'INVALID_CREDENTIALS', 'Incorrect email or password.', 401)
    }
    if (!user.emailVerifiedAt) {
      return fail(c, 'EMAIL_NOT_VERIFIED', 'Verify your email before signing in.', 403)
    }
    if (user.suspendedAt) {
      return fail(c, 'ACCOUNT_SUSPENDED', 'This account is suspended.', 403)
    }
    if (
      parsed.data.audience === 'admin' &&
      user.email === JUDGE_DEMO_ADMIN_EMAIL &&
      config.DEMO_ADMIN_LOGIN_ENABLED !== 'true'
    ) {
      return fail(c, 'FORBIDDEN', 'Demo admin access is disabled on this deployment.', 403)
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
