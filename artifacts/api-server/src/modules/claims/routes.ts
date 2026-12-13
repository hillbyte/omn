import { Hono } from 'hono'
import { z } from 'zod'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import {
  db,
  claims,
  eventContributions,
  events,
  fundDays,
  fundPrograms,
  masjidMembers,
  masjids,
  paymentMethods,
} from '@workspace/db'
import { GetMyGivingHistoryResponse } from '@workspace/api-zod'
import { ok, fail } from '../../lib/response'
import { getSession } from '../../lib/auth'
import { writeAuditLog } from '../../lib/audit'

const createClaimSchema = z.object({
  fundDayId: z.string().uuid(),
  donorName: z.string().min(2).max(120),
  kind: z.enum(['money', 'meals', 'water', 'volunteer']),
  quantity: z.number().int().min(0).default(0),
  amountMinor: z.number().int().min(0).default(0),
  currency: z.string().length(3).default('INR'),
  paymentProvider: z.enum(['direct', 'razorpay', 'stripe']).default('direct'),
})

const markPaidSchema = z.object({
  paymentRef: z.string().min(2).max(160).optional(),
})

const eventContributionDecisionSchema = z.object({
  decision: z.enum(['confirm', 'reject']),
})

export function registerClaimRoutes(app: Hono) {
  app.get('/v1/me/giving', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in to view your giving history.', 401)

    const [eventContributionsForDonor, ramadanClaimsForDonor] = await Promise.all([
      db
        .select({
          id: eventContributions.id,
          eventTitle: events.title,
          masjidName: masjids.name,
          amountMinor: eventContributions.amountMinor,
          currency: eventContributions.currency,
          status: eventContributions.status,
          createdAt: eventContributions.createdAt,
        })
        .from(eventContributions)
        .innerJoin(events, eq(eventContributions.eventId, events.id))
        .innerJoin(masjids, eq(events.masjidId, masjids.id))
        .where(eq(eventContributions.userId, session.userId))
        .orderBy(desc(eventContributions.createdAt))
        .limit(100),
      db
        .select({
          id: claims.id,
          programTitle: fundPrograms.title,
          eventTitle: events.title,
          masjidName: masjids.name,
          dayNumber: fundDays.dayNumber,
          dayDate: fundDays.date,
          kind: claims.kind,
          quantity: claims.quantity,
          amountMinor: claims.amountMinor,
          currency: claims.currency,
          status: claims.status,
          createdAt: claims.createdAt,
        })
        .from(claims)
        .innerJoin(fundDays, eq(claims.fundDayId, fundDays.id))
        .innerJoin(fundPrograms, eq(fundDays.programId, fundPrograms.id))
        .innerJoin(events, eq(fundPrograms.eventId, events.id))
        .innerJoin(masjids, eq(fundPrograms.masjidId, masjids.id))
        .where(eq(claims.userId, session.userId))
        .orderBy(desc(claims.createdAt))
        .limit(100),
    ])

    const history = {
      eventContributions: eventContributionsForDonor,
      ramadanClaims: ramadanClaimsForDonor,
    }
    GetMyGivingHistoryResponse.parse({ ok: true, data: history })
    return ok(c, history)
  })

  // Atomic claim creation: locks fund_day row in a transaction so claims NEVER overbook
  app.post('/v1/claims', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = createClaimSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid claim details.', 400, parsed.error.flatten())
    }

    const d = parsed.data
    if (d.kind === 'money' && d.amountMinor <= 0) {
      return fail(c, 'VALIDATION_ERROR', 'Amount must be greater than zero.', 400)
    }
    if (d.kind !== 'money' && d.quantity <= 0) {
      return fail(c, 'VALIDATION_ERROR', 'Quantity must be greater than zero.', 400)
    }

    const session = await getSession(c, 'web')

    try {
      const created = await db.transaction(async (tx) => {
        // Lock the fund_days row FOR UPDATE to prevent concurrent overbooking
        const lockedRows = await tx.execute(
          sql`SELECT id, target_minor, need_meals, need_water, need_volunteers FROM fund_days WHERE id = ${d.fundDayId} FOR UPDATE`,
        )
        const locked = lockedRows.rows[0] as
          | {
              id: string
              target_minor: number
              need_meals: number
              need_water: number
              need_volunteers: number
            }
          | undefined

        if (!locked) {
          throw new Error('NOT_FOUND')
        }

        const [fundContext] = await tx
          .select({
            masjidId: fundPrograms.masjidId,
            eventStatus: events.status,
            masjidStatus: masjids.status,
          })
          .from(fundDays)
          .innerJoin(fundPrograms, eq(fundDays.programId, fundPrograms.id))
          .innerJoin(events, eq(fundPrograms.eventId, events.id))
          .innerJoin(masjids, eq(fundPrograms.masjidId, masjids.id))
          .where(eq(fundDays.id, d.fundDayId))
          .limit(1)
        if (!fundContext || fundContext.eventStatus !== 'active' || fundContext.masjidStatus === 'suspended') {
          throw new Error('FUNDING_UNAVAILABLE')
        }

        if (d.kind === 'money') {
          if (fundContext.masjidStatus !== 'verified') throw new Error('PAYMENTS_UNAVAILABLE')
          const methods = await tx
            .select({ status: paymentMethods.status })
            .from(paymentMethods)
            .where(eq(paymentMethods.masjidId, fundContext.masjidId))
          if (methods.some((method) => method.status === 'pending')) {
            throw new Error('PAYMENTS_PAUSED')
          }
          if (!methods.some((method) => method.status === 'verified')) {
            throw new Error('PAYMENT_METHOD_UNAVAILABLE')
          }
        }

        const existingClaims = await tx
          .select()
          .from(claims)
          .where(
            and(
              eq(claims.fundDayId, d.fundDayId),
              inArray(claims.status, ['pledged', 'paid', 'confirmed']),
            ),
          )

        if (d.kind === 'money') {
          const used = existingClaims
            .filter((cl) => cl.kind === 'money')
            .reduce((sum, cl) => sum + cl.amountMinor, 0)
          const remaining = Math.max(0, Number(locked.target_minor) - used)
          if (d.amountMinor > remaining) {
            throw new Error(`OVERBOOKED:Only ${Math.floor(remaining / 100)} remaining for this night.`)
          }
        } else {
          const needMap = {
            meals: Number(locked.need_meals),
            water: Number(locked.need_water),
            volunteer: Number(locked.need_volunteers),
          }
          const used = existingClaims
            .filter((cl) => cl.kind === d.kind)
            .reduce((sum, cl) => sum + cl.quantity, 0)
          const remaining = Math.max(0, needMap[d.kind] - used)
          if (d.quantity > remaining) {
            throw new Error(`OVERBOOKED:Only ${remaining} ${d.kind} remaining for this night.`)
          }
        }

        const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000) // 6h expiry window
        const [inserted] = await tx
          .insert(claims)
          .values({
            fundDayId: d.fundDayId,
            userId: session?.userId ?? null,
            donorName: d.donorName.trim(),
            kind: d.kind,
            quantity: d.kind === 'money' ? 0 : d.quantity,
            amountMinor: d.kind === 'money' ? d.amountMinor : 0,
            currency: d.currency.toUpperCase(),
            paymentProvider: d.paymentProvider,
            status: 'pledged',
            expiresAt,
          })
          .returning()

        return inserted
      })

      return ok(c, { claim: created }, 201)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Claim failed'
      if (msg === 'NOT_FOUND') {
        return fail(c, 'NOT_FOUND', 'Selected night was not found.', 404)
      }
      if (msg === 'FUNDING_UNAVAILABLE') {
        return fail(c, 'NOT_FOUND', 'This event is no longer accepting new claims.', 404)
      }
      if (msg === 'PAYMENTS_UNAVAILABLE') {
        return fail(c, 'PAYMENTS_UNAVAILABLE', 'This masjid must complete verification before accepting money.', 409)
      }
      if (msg === 'PAYMENTS_PAUSED') {
        return fail(c, 'PAYMENTS_PAUSED', 'Payment details are under staff review. Try again after re-approval.', 409)
      }
      if (msg === 'PAYMENT_METHOD_UNAVAILABLE') {
        return fail(c, 'PAYMENT_METHOD_UNAVAILABLE', 'This masjid has no approved payment method available.', 409)
      }
      if (msg.startsWith('OVERBOOKED:')) {
        return fail(c, 'OVERBOOKED', msg.slice('OVERBOOKED:'.length), 409)
      }
      throw err
    }
  })

  // Donor marks direct payment as paid (status: pledged -> paid; still shows as "funded", NOT "covered")
  app.post('/v1/claims/:id/mark-paid', async (c) => {
    const id = c.req.param('id')
    const body = await c.req.json().catch(() => ({}))
    const parsed = markPaidSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid payment reference.', 400)
    }

    const [existing] = await db.select().from(claims).where(eq(claims.id, id)).limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Claim not found.', 404)
    if (existing.status !== 'pledged') {
      return fail(c, 'INVALID_STATE', `Claim is already ${existing.status}.`, 409)
    }

    const [updated] = await db
      .update(claims)
      .set({
        status: 'paid',
        paymentRef: parsed.data.paymentRef?.trim() || 'Direct transfer marked paid',
      })
      .where(eq(claims.id, id))
      .returning()

    return ok(c, { claim: updated })
  })

  // Manager confirmations inbox for a masjid
  app.get('/v1/masjids/:id/claims', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!member) return fail(c, 'FORBIDDEN', 'Masjid membership required.', 403)

    const rows = await db
      .select({
        id: claims.id,
        donorName: claims.donorName,
        kind: claims.kind,
        quantity: claims.quantity,
        amountMinor: claims.amountMinor,
        currency: claims.currency,
        paymentProvider: claims.paymentProvider,
        paymentRef: claims.paymentRef,
        status: claims.status,
        expiresAt: claims.expiresAt,
        confirmedAt: claims.confirmedAt,
        createdAt: claims.createdAt,
        dayNumber: fundDays.dayNumber,
        date: fundDays.date,
      })
      .from(claims)
      .innerJoin(fundDays, eq(claims.fundDayId, fundDays.id))
      .innerJoin(fundPrograms, eq(fundDays.programId, fundPrograms.id))
      .where(eq(fundPrograms.masjidId, masjidId))
      .orderBy(desc(claims.createdAt))
      .limit(100)

    return ok(c, { claims: rows })
  })

  // Masjid confirms receipt/delivery -> gap becomes "covered"
  app.post('/v1/claims/:id/confirm', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const id = c.req.param('id')
    const [row] = await db
      .select({
        claim: claims,
        masjidId: fundPrograms.masjidId,
      })
      .from(claims)
      .innerJoin(fundDays, eq(claims.fundDayId, fundDays.id))
      .innerJoin(fundPrograms, eq(fundDays.programId, fundPrograms.id))
      .where(eq(claims.id, id))
      .limit(1)

    if (!row) return fail(c, 'NOT_FOUND', 'Claim not found.', 404)

    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, row.masjidId)))
      .limit(1)
    if (!member) return fail(c, 'FORBIDDEN', 'Masjid staff access required.', 403)

    const [updated] = await db
      .update(claims)
      .set({
        status: 'confirmed',
        confirmedAt: new Date(),
        confirmedBy: session.userId,
      })
      .where(eq(claims.id, id))
      .returning()

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: 'claim.confirmed',
      entityType: 'claim',
      entityId: updated.id,
      before: { status: row.claim.status },
      after: { status: 'confirmed' },
    })

    return ok(c, { claim: updated })
  })

  // Masjid cancels an unreceived claim -> reopens the gap
  app.post('/v1/claims/:id/cancel', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const id = c.req.param('id')
    const [row] = await db
      .select({
        claim: claims,
        masjidId: fundPrograms.masjidId,
      })
      .from(claims)
      .innerJoin(fundDays, eq(claims.fundDayId, fundDays.id))
      .innerJoin(fundPrograms, eq(fundDays.programId, fundPrograms.id))
      .where(eq(claims.id, id))
      .limit(1)

    if (!row) return fail(c, 'NOT_FOUND', 'Claim not found.', 404)

    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, row.masjidId)))
      .limit(1)
    if (!member) return fail(c, 'FORBIDDEN', 'Masjid staff access required.', 403)

    const [updated] = await db
      .update(claims)
      .set({ status: 'cancelled' })
      .where(eq(claims.id, id))
      .returning()

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: 'claim.cancelled',
      entityType: 'claim',
      entityId: updated.id,
      before: { status: row.claim.status },
      after: { status: 'cancelled' },
    })

    return ok(c, { claim: updated })
  })

  app.get('/v1/masjids/:id/event-contributions', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const [member] = await db
      .select({ role: masjidMembers.role })
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!member || member.role === 'volunteer') {
      return fail(c, 'FORBIDDEN', 'Masjid manager access required.', 403)
    }

    const contributions = await db
      .select({
        id: eventContributions.id,
        eventId: eventContributions.eventId,
        eventTitle: events.title,
        donorName: eventContributions.donorName,
        amountMinor: eventContributions.amountMinor,
        currency: eventContributions.currency,
        paymentMethodLabel: eventContributions.paymentMethodLabel,
        paymentRef: eventContributions.paymentRef,
        status: eventContributions.status,
        createdAt: eventContributions.createdAt,
        reviewedAt: eventContributions.reviewedAt,
      })
      .from(eventContributions)
      .innerJoin(events, eq(events.id, eventContributions.eventId))
      .where(eq(events.masjidId, masjidId))
      .orderBy(desc(eventContributions.createdAt))
      .limit(100)

    return ok(c, { contributions })
  })

  app.post('/v1/event-contributions/:id/decision', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const idResult = z.string().uuid().safeParse(c.req.param('id'))
    if (!idResult.success) return fail(c, 'VALIDATION_ERROR', 'Invalid contribution ID.', 400)
    const body = await c.req.json().catch(() => null)
    const parsed = eventContributionDecisionSchema.safeParse(body)
    if (!parsed.success) return fail(c, 'VALIDATION_ERROR', 'Choose confirm or reject.', 400)

    const [row] = await db
      .select({
        contribution: eventContributions,
        eventTitle: events.title,
        masjidId: events.masjidId,
      })
      .from(eventContributions)
      .innerJoin(events, eq(events.id, eventContributions.eventId))
      .where(eq(eventContributions.id, idResult.data))
      .limit(1)
    if (!row) return fail(c, 'NOT_FOUND', 'Contribution not found.', 404)

    const [member] = await db
      .select({ role: masjidMembers.role })
      .from(masjidMembers)
      .where(
        and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, row.masjidId)),
      )
      .limit(1)
    if (!member || member.role === 'volunteer') {
      return fail(c, 'FORBIDDEN', 'Masjid manager access required.', 403)
    }
    if (row.contribution.status !== 'pending') {
      return fail(c, 'INVALID_STATE', 'This contribution has already been reviewed.', 409)
    }

    const nextStatus = parsed.data.decision === 'confirm' ? 'confirmed' : 'rejected'
    const [updated] = await db
      .update(eventContributions)
      .set({
        status: nextStatus,
        reviewedAt: new Date(),
        reviewedBy: session.userId,
      })
      .where(
        and(
          eq(eventContributions.id, row.contribution.id),
          eq(eventContributions.status, 'pending'),
        ),
      )
      .returning()
    if (!updated) return fail(c, 'INVALID_STATE', 'This contribution has already been reviewed.', 409)

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: `event_contribution.${parsed.data.decision === 'confirm' ? 'confirmed' : 'rejected'}`,
      entityType: 'event_contribution',
      entityId: updated.id,
      before: { status: row.contribution.status, eventId: row.contribution.eventId },
      after: { status: nextStatus, eventTitle: row.eventTitle, amountMinor: updated.amountMinor },
    })

    return ok(c, { contribution: updated })
  })

  // Transparency feed for a masjid (recent confirmed & funded claims, donor first name only)
  app.get('/v1/masjids/:slug/transparency', async (c) => {
    const slug = c.req.param('slug')
    const [masjid] = await db.select().from(masjids).where(eq(masjids.slug, slug)).limit(1)
    if (!masjid) return fail(c, 'NOT_FOUND', 'Masjid not found.', 404)

    const rows = await db
      .select({
        id: claims.id,
        donorName: claims.donorName,
        kind: claims.kind,
        quantity: claims.quantity,
        amountMinor: claims.amountMinor,
        currency: claims.currency,
        status: claims.status,
        confirmedAt: claims.confirmedAt,
        createdAt: claims.createdAt,
        dayNumber: fundDays.dayNumber,
        date: fundDays.date,
      })
      .from(claims)
      .innerJoin(fundDays, eq(claims.fundDayId, fundDays.id))
      .innerJoin(fundPrograms, eq(fundDays.programId, fundPrograms.id))
      .where(
        and(
          eq(fundPrograms.masjidId, masjid.id),
          inArray(claims.status, ['pledged', 'paid', 'confirmed']),
        ),
      )
      .orderBy(desc(claims.createdAt))
      .limit(50)

    return ok(c, { ledger: rows })
  })
}
