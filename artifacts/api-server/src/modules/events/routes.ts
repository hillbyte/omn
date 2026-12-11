import { Hono } from 'hono'
import { z } from 'zod'
import { and, desc, eq, ne } from 'drizzle-orm'
import {
  db,
  events,
  fundPrograms,
  fundDays,
  masjids,
  masjidMembers,
  paymentMethods,
} from '@workspace/db'
import { ok, fail } from '../../lib/response'
import { getSession } from '../../lib/auth'
import { addDaysIso, todayIsoDate } from '../../lib/geo'
import { getProgramByEventId } from '../../lib/fund-summary'

const createEventSchema = z.object({
  masjidId: z.string().uuid(),
  type: z.enum(['fundraiser', 'iftar_fund', 'urgent_need', 'community', 'volunteer_drive']),
  title: z.string().min(3).max(200),
  description: z.string().max(2000).optional(),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  goalMinor: z.number().int().min(0).default(0),
  currency: z.string().length(3).default('INR'),
  needMealsPerDay: z.number().int().min(0).default(150),
  needWaterPerDay: z.number().int().min(0).default(20),
  needVolunteersPerDay: z.number().int().min(0).default(8),
})

const updateFundDaySchema = z.object({
  targetMinor: z.number().int().min(0),
  needMeals: z.number().int().min(0),
  needWater: z.number().int().min(0),
  needVolunteers: z.number().int().min(0),
})

export function registerEventRoutes(app: Hono) {
  // Public multipurpose feed of masjid needs & events
  app.get('/v1/events', async (c) => {
    const typeFilter = c.req.query('type')?.trim()
    const rows = await db
      .select({
        id: events.id,
        type: events.type,
        title: events.title,
        description: events.description,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        status: events.status,
        goalMinor: events.goalMinor,
        currency: events.currency,
        createdAt: events.createdAt,
        masjidId: masjids.id,
        masjidName: masjids.name,
        masjidSlug: masjids.slug,
        masjidCity: masjids.city,
        masjidVerified: masjids.status,
      })
      .from(events)
      .innerJoin(masjids, eq(events.masjidId, masjids.id))
      .where(and(eq(events.status, 'active'), ne(masjids.status, 'suspended')))
      .orderBy(desc(events.createdAt))
      .limit(40)

    const filtered =
      typeFilter && typeFilter !== 'all' ? rows.filter((r) => r.type === typeFilter) : rows

    return ok(
      c,
      filtered.map((r) => ({
        ...r,
        verified: r.masjidVerified === 'verified',
      })),
    )
  })

  app.get('/v1/events/:id', async (c) => {
    const id = c.req.param('id')
    const [event] = await db.select().from(events).where(eq(events.id, id)).limit(1)
    if (!event) return fail(c, 'NOT_FOUND', 'Event not found.', 404)

    const [masjid] = await db.select().from(masjids).where(eq(masjids.id, event.masjidId)).limit(1)
    const nightStrip = await getProgramByEventId(event.id)

    const allMethods = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.masjidId, event.masjidId))
    const hasPending = allMethods.some((pm) => pm.status === 'pending')
    const verifiedPayment = hasPending ? null : allMethods.find((pm) => pm.status === 'verified') ?? null

    return ok(c, {
      event,
      masjid: masjid
        ? {
            id: masjid.id,
            name: masjid.name,
            slug: masjid.slug,
            city: masjid.city,
            address: masjid.address,
            verified: masjid.status === 'verified',
          }
        : null,
      nightStrip,
      verifiedPayment,
      paymentsPausedForReview: hasPending,
    })
  })

  app.post('/v1/events', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const body = await c.req.json().catch(() => null)
    const parsed = createEventSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid event fields.', 400, parsed.error.flatten())
    }

    const d = parsed.data
    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, d.masjidId)))
      .limit(1)
    if (!member || member.role === 'volunteer') {
      return fail(c, 'FORBIDDEN', 'Manager or owner role required.', 403)
    }

    const today = todayIsoDate()
    const startDate = d.startsAt ? d.startsAt.slice(0, 10) : today
    const endDate = d.endsAt ? d.endsAt.slice(0, 10) : addDaysIso(startDate, 29)

    const [createdEvent] = await db
      .insert(events)
      .values({
        masjidId: d.masjidId,
        type: d.type,
        title: d.title.trim(),
        description: d.description ?? null,
        startsAt: new Date(`${startDate}T12:00:00Z`),
        endsAt: new Date(`${endDate}T18:00:00Z`),
        status: 'active',
        goalMinor: d.goalMinor,
        currency: d.currency.toUpperCase(),
      })
      .returning()

    let programId: string | null = null
    if (d.type === 'iftar_fund' && d.goalMinor > 0) {
      const [program] = await db
        .insert(fundPrograms)
        .values({
          eventId: createdEvent.id,
          masjidId: d.masjidId,
          title: createdEvent.title,
          monthTargetMinor: d.goalMinor,
          currency: createdEvent.currency,
          startDate,
          endDate,
        })
        .returning()

      programId = program.id
      const dailyTarget = Math.floor(d.goalMinor / 30)
      await db.insert(fundDays).values(
        Array.from({ length: 30 }, (_, i) => ({
          programId: program.id,
          dayNumber: i + 1,
          date: addDaysIso(startDate, i),
          targetMinor: dailyTarget,
          needMeals: d.needMealsPerDay,
          needWater: d.needWaterPerDay,
          needVolunteers: d.needVolunteersPerDay,
        })),
      )
    }

    return ok(c, { event: createdEvent, programId }, 201)
  })

  app.patch('/v1/funds/days/:dayId', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const dayId = c.req.param('dayId')
    const [day] = await db.select().from(fundDays).where(eq(fundDays.id, dayId)).limit(1)
    if (!day) return fail(c, 'NOT_FOUND', 'Fund day not found.', 404)

    const [program] = await db
      .select()
      .from(fundPrograms)
      .where(eq(fundPrograms.id, day.programId))
      .limit(1)
    if (!program) return fail(c, 'NOT_FOUND', 'Fund program not found.', 404)

    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(
        and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, program.masjidId)),
      )
      .limit(1)
    if (!member || member.role === 'volunteer') {
      return fail(c, 'FORBIDDEN', 'Manager or owner role required.', 403)
    }

    const body = await c.req.json().catch(() => null)
    const parsed = updateFundDaySchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid daily target values.', 400)
    }

    const [updated] = await db
      .update(fundDays)
      .set(parsed.data)
      .where(eq(fundDays.id, dayId))
      .returning()

    return ok(c, { day: updated })
  })
}
