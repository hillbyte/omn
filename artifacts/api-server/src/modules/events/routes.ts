import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { and, desc, eq, ne } from 'drizzle-orm'
import {
  db,
  events,
  eventContributions,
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
import { getEventFundingSummaries } from '../../lib/event-funding'
import { logger } from '../../lib/logger'
import { notifyMasjidFollowers } from '../../lib/follow-alerts'
import { writeAuditLog } from '../../lib/audit'
import {
  deletePrivateObject,
  getPrivateObject,
  ObjectStorageConfigurationError,
} from '../../lib/object-storage'
import {
  EventImageValidationError,
  MAX_EVENT_IMAGE_BYTES,
  storeEventImage,
  toPublicEvent,
} from '../../lib/event-images'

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

const updateEventSchema = z.object({
  title: z.string().min(3).max(200).optional(),
  description: z.string().max(2000).optional(),
  removeImage: z.boolean().optional().default(false),
})

function isFile(value: File | string | null): value is File {
  return typeof File !== 'undefined' && value instanceof File
}

async function readEventSubmission(c: Context) {
  if (!c.req.header('content-type')?.includes('multipart/form-data')) {
    return {
      body: await c.req.json().catch(() => null),
      image: null as File | null,
      invalidImageField: false,
      invalidRemoveImage: false,
    }
  }

  const form = await c.req.formData().catch(() => null)
  if (!form) {
    return { body: null, image: null, invalidImageField: false, invalidRemoveImage: false }
  }

  const imageValue = form.get('file')
  const image = isFile(imageValue) ? imageValue : null
  const removeImageValue = form.get('removeImage')
  const invalidRemoveImage =
    removeImageValue !== null && removeImageValue !== 'true' && removeImageValue !== 'false'

  return {
    body: {
      masjidId: form.get('masjidId'),
      type: form.get('type'),
      title: form.get('title'),
      description: form.get('description') ?? undefined,
      goalMinor: form.has('goalMinor') ? Number(form.get('goalMinor')) : undefined,
      currency: form.get('currency') ?? undefined,
      removeImage: removeImageValue === 'true',
    },
    image,
    invalidImageField: imageValue !== null && !isFile(imageValue),
    invalidRemoveImage,
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError'
}

function canManageMasjid(role: string | null | undefined): boolean {
  return role === 'owner' || role === 'manager'
}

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
    const masjidIdValue = c.req.query('masjidId')?.trim()
    const masjidIdResult = masjidIdValue ? z.string().uuid().safeParse(masjidIdValue) : null
    if (masjidIdResult && !masjidIdResult.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid masjid ID.', 400)
    }
    const conditions = [eq(events.status, 'active'), ne(masjids.status, 'suspended')]
    if (masjidIdResult?.success) conditions.push(eq(events.masjidId, masjidIdResult.data))
    if (typeFilter && typeFilter !== 'all') conditions.push(eq(events.type, typeFilter))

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
        imageKey: events.imageKey,
        imageMimeType: events.imageMimeType,
        imageSizeBytes: events.imageSizeBytes,
        imageUpdatedAt: events.imageUpdatedAt,
        masjidId: masjids.id,
        masjidName: masjids.name,
        masjidSlug: masjids.slug,
        masjidCity: masjids.city,
        masjidCountry: masjids.country,
        masjidVerified: masjids.status,
      })
      .from(events)
      .innerJoin(masjids, eq(events.masjidId, masjids.id))
      .where(and(...conditions))
      .orderBy(desc(events.createdAt))
      .limit(40)

    const funding = await getEventFundingSummaries(rows.map((row) => row.id))
    return ok(
      c,
      rows.map((row) => ({
        ...toPublicEvent(row),
        masjidCountry: row.masjidCountry ?? null,
        verified: row.masjidVerified === 'verified',
        funding: funding.get(row.id) ?? null,
      })),
    )
  })

  app.get('/v1/events/:id', async (c) => {
    const parsedId = z.string().uuid().safeParse(c.req.param('id'))
    if (!parsedId.success) return fail(c, 'VALIDATION_ERROR', 'Invalid event ID.', 400)
    const id = parsedId.data
    const [event] = await db.select().from(events).where(eq(events.id, id)).limit(1)
    if (!event || event.status !== 'active') return fail(c, 'NOT_FOUND', 'Event not found.', 404)

    const [masjid] = await db.select().from(masjids).where(eq(masjids.id, event.masjidId)).limit(1)
    const nightStrip = await getProgramByEventId(event.id)

    const allMethods = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.masjidId, event.masjidId))
    const hasPending = allMethods.some((pm) => pm.status === 'pending')
    const verifiedMethods = hasPending || masjid?.status !== 'verified'
      ? []
      : allMethods
          .filter((pm) => pm.status === 'verified')
          .map((pm) => ({
            id: pm.id,
            type: pm.type,
            label: pm.label,
            details: {
              upiId: pm.details.upiId,
              payeeName: pm.details.payeeName,
              accountName: pm.details.accountName,
              accountNumber: pm.details.accountNumber,
              ifsc: pm.details.ifsc,
              bankName: pm.details.bankName,
              paymentUrl: pm.details.paymentUrl,
            },
          }))
    const funding = await getEventFundingSummaries([event.id])

    return ok(c, {
      event: toPublicEvent(event),
      masjid: masjid
        ? {
            id: masjid.id,
            name: masjid.name,
            slug: masjid.slug,
            city: masjid.city,
            country: masjid.country ?? null,
            address: masjid.address,
            verified: masjid.status === 'verified',
          }
        : null,
      nightStrip,
      funding: funding.get(event.id) ?? null,
      paymentMethods: verifiedMethods,
      verifiedPayment: verifiedMethods[0] ?? null,
      paymentsPausedForReview: hasPending || masjid?.status !== 'verified',
    })
  })

  app.post('/v1/events/:id/contributions', async (c) => {
    const parsedId = z.string().uuid().safeParse(c.req.param('id'))
    if (!parsedId.success) return fail(c, 'VALIDATION_ERROR', 'Invalid event ID.', 400)
    const body = await c.req.json().catch(() => null)
    const parsedBody = z
      .object({
        donorName: z.string().trim().min(2).max(120),
        amountMinor: z.number().int().min(1).max(2_000_000_000),
        paymentMethodId: z.string().uuid(),
        paymentRef: z.string().trim().min(2).max(160),
      })
      .safeParse(body)
    if (!parsedBody.success) {
      return fail(c, 'VALIDATION_ERROR', 'Enter your name, amount, payment method, and transfer reference.', 400)
    }

    const [event] = await db.select().from(events).where(eq(events.id, parsedId.data)).limit(1)
    if (!event || event.status !== 'active' || event.goalMinor <= 0) {
      return fail(c, 'NOT_FOUND', 'This event is not accepting contributions.', 404)
    }

    const [masjid] = await db
      .select({ id: masjids.id, status: masjids.status })
      .from(masjids)
      .where(eq(masjids.id, event.masjidId))
      .limit(1)
    if (!masjid || masjid.status !== 'verified') {
      return fail(c, 'PAYMENTS_UNAVAILABLE', 'This masjid cannot accept direct contributions right now.', 409)
    }

    const methods = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.masjidId, masjid.id))
    if (methods.some((method) => method.status === 'pending')) {
      return fail(c, 'PAYMENTS_PAUSED', 'Payment details are under staff review. Try again after re-approval.', 409)
    }

    const paymentMethod = methods.find(
      (method) => method.id === parsedBody.data.paymentMethodId && method.status === 'verified',
    )
    if (!paymentMethod) {
      return fail(c, 'PAYMENT_METHOD_UNAVAILABLE', 'That approved payment method is no longer available.', 409)
    }

    const session = await getSession(c, 'web')
    const [contribution] = await db
      .insert(eventContributions)
      .values({
        eventId: event.id,
        userId: session?.userId ?? null,
        donorName: parsedBody.data.donorName,
        amountMinor: parsedBody.data.amountMinor,
        currency: event.currency,
        paymentMethodId: paymentMethod.id,
        paymentMethodLabel: paymentMethod.label,
        paymentRef: parsedBody.data.paymentRef,
        status: 'pending',
      })
      .returning({
        id: eventContributions.id,
        amountMinor: eventContributions.amountMinor,
        currency: eventContributions.currency,
        status: eventContributions.status,
      })

    return ok(c, { contribution }, 201)
  })

  // Event images remain private in the object store. This route exposes only
  // the image currently associated with a public, active event.
  app.get('/v1/events/:id/image', async (c) => {
    const parsedId = z.string().uuid().safeParse(c.req.param('id'))
    if (!parsedId.success) return fail(c, 'NOT_FOUND', 'Event image not found.', 404)

    const [event] = await db.select().from(events).where(eq(events.id, parsedId.data)).limit(1)
    if (!event || event.status !== 'active' || !event.imageKey || !event.imageMimeType) {
      return fail(c, 'NOT_FOUND', 'Event image not found.', 404)
    }
    const [masjid] = await db.select({ status: masjids.status }).from(masjids).where(eq(masjids.id, event.masjidId)).limit(1)
    if (!masjid || masjid.status === 'suspended') {
      return fail(c, 'NOT_FOUND', 'Event image not found.', 404)
    }

    try {
      const bytes = await getPrivateObject(event.imageKey)
      const responseBody = new Uint8Array(bytes.byteLength)
      responseBody.set(bytes)
      return c.body(responseBody, 200, {
        'Content-Type': event.imageMimeType,
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
      })
    } catch (error) {
      if (error instanceof ObjectStorageConfigurationError) {
        return fail(c, 'STORAGE_NOT_CONFIGURED', error.message, 503)
      }
      logger.error({ errorName: errorName(error), eventId: event.id }, 'Event image could not be loaded')
      return fail(c, 'STORAGE_ERROR', 'Event image is temporarily unavailable.', 502)
    }
  })

  app.post(
    '/v1/events',
    bodyLimit({
      maxSize: MAX_EVENT_IMAGE_BYTES + 128 * 1024,
      onError: (c) => fail(c, 'FILE_TOO_LARGE', 'Choose an event image up to 3 MB.', 413),
    }),
    async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const submission = await readEventSubmission(c)
    const parsed = createEventSchema.safeParse(submission.body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid event fields.', 400, parsed.error.flatten())
    }
    if (submission.invalidImageField) {
      return fail(c, 'VALIDATION_ERROR', 'Choose one valid image file.', 400)
    }

    const d = parsed.data
    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, d.masjidId)))
      .limit(1)
    if (!canManageMasjid(member?.role)) {
      return fail(c, 'FORBIDDEN', 'Manager or owner role required.', 403)
    }

    let storedImage: Awaited<ReturnType<typeof storeEventImage>> | null = null
    if (submission.image) {
      try {
        storedImage = await storeEventImage(d.masjidId, submission.image)
      } catch (error) {
        if (error instanceof EventImageValidationError) {
          const code = error.status === 413 ? 'FILE_TOO_LARGE' : 'INVALID_IMAGE'
          return fail(c, code, error.message, error.status)
        }
        if (error instanceof ObjectStorageConfigurationError) {
          return fail(c, 'STORAGE_NOT_CONFIGURED', error.message, 503)
        }
        logger.error({ errorName: errorName(error), masjidId: d.masjidId }, 'Event image upload failed')
        return fail(c, 'STORAGE_ERROR', 'Event image could not be stored.', 502)
      }
    }

    const today = todayIsoDate()
    const startDate = d.startsAt ? d.startsAt.slice(0, 10) : today
    const endDate = d.endsAt ? d.endsAt.slice(0, 10) : addDaysIso(startDate, 29)

    let createdEvent: typeof events.$inferSelect
    try {
      const [created] = await db
        .insert(events)
        .values({
          masjidId: d.masjidId,
          type: d.type,
          title: d.title.trim(),
          description: d.description ?? null,
          imageKey: storedImage?.key ?? null,
          imageMimeType: storedImage?.mimeType ?? null,
          imageSizeBytes: storedImage?.sizeBytes ?? null,
          imageUpdatedAt: storedImage?.updatedAt ?? null,
          startsAt: new Date(`${startDate}T12:00:00Z`),
          endsAt: new Date(`${endDate}T18:00:00Z`),
          status: 'active',
          goalMinor: d.goalMinor,
          currency: d.currency.toUpperCase(),
        })
        .returning()
      createdEvent = created!
    } catch (error) {
      if (storedImage) {
        try {
          await deletePrivateObject(storedImage.key)
        } catch (cleanupError) {
          logger.warn({ errorName: errorName(cleanupError) }, 'Unattached event image cleanup failed')
        }
      }
      throw error
    }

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

    try {
      await notifyMasjidFollowers({
        id: createdEvent.id,
        masjidId: createdEvent.masjidId,
        type: createdEvent.type,
        title: createdEvent.title,
      })
    } catch (error) {
      logger.warn(
        { errorName: errorName(error), eventId: createdEvent.id },
        'The public post was created, but follower alerts could not be processed',
      )
    }

    return ok(c, { event: toPublicEvent(createdEvent), programId }, 201)
  })

  app.patch(
    '/v1/events/:id',
    bodyLimit({
      maxSize: MAX_EVENT_IMAGE_BYTES + 128 * 1024,
      onError: (c) => fail(c, 'FILE_TOO_LARGE', 'Choose an event image up to 3 MB.', 413),
    }),
    async (c) => {
      const session = await getSession(c, 'web')
      if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

      const parsedId = z.string().uuid().safeParse(c.req.param('id'))
      if (!parsedId.success) return fail(c, 'VALIDATION_ERROR', 'Invalid event ID.', 400)
      const [existing] = await db.select().from(events).where(eq(events.id, parsedId.data)).limit(1)
      if (!existing) return fail(c, 'NOT_FOUND', 'Event not found.', 404)

      const [member] = await db
        .select()
        .from(masjidMembers)
        .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, existing.masjidId)))
        .limit(1)
      if (!canManageMasjid(member?.role)) {
        return fail(c, 'FORBIDDEN', 'Manager or owner role required.', 403)
      }

      const submission = await readEventSubmission(c)
      const parsed = updateEventSchema.safeParse(submission.body)
      if (!parsed.success || submission.invalidImageField || submission.invalidRemoveImage) {
        return fail(c, 'VALIDATION_ERROR', 'Invalid event update fields.', 400)
      }
      if (parsed.data.removeImage && submission.image) {
        return fail(c, 'VALIDATION_ERROR', 'Choose either a new image or remove the current image.', 400)
      }
      if (
        parsed.data.title === undefined &&
        parsed.data.description === undefined &&
        !submission.image &&
        !parsed.data.removeImage
      ) {
        return fail(c, 'VALIDATION_ERROR', 'Change a title, description, or image before saving.', 400)
      }

      let storedImage: Awaited<ReturnType<typeof storeEventImage>> | null = null
      if (submission.image) {
        try {
          storedImage = await storeEventImage(existing.masjidId, submission.image)
        } catch (error) {
          if (error instanceof EventImageValidationError) {
            const code = error.status === 413 ? 'FILE_TOO_LARGE' : 'INVALID_IMAGE'
            return fail(c, code, error.message, error.status)
          }
          if (error instanceof ObjectStorageConfigurationError) {
            return fail(c, 'STORAGE_NOT_CONFIGURED', error.message, 503)
          }
          logger.error(
            { errorName: errorName(error), eventId: existing.id },
            'Event image replacement failed',
          )
          return fail(c, 'STORAGE_ERROR', 'Event image could not be stored.', 502)
        }
      }

      const update: Partial<typeof events.$inferInsert> = {}
      if (parsed.data.title !== undefined) update.title = parsed.data.title.trim()
      if (parsed.data.description !== undefined) update.description = parsed.data.description.trim() || null
      if (storedImage) {
        update.imageKey = storedImage.key
        update.imageMimeType = storedImage.mimeType
        update.imageSizeBytes = storedImage.sizeBytes
        update.imageUpdatedAt = storedImage.updatedAt
      } else if (parsed.data.removeImage) {
        update.imageKey = null
        update.imageMimeType = null
        update.imageSizeBytes = null
        update.imageUpdatedAt = null
      }

      let updatedEvent: typeof events.$inferSelect
      try {
        const [updated] = await db
          .update(events)
          .set(update)
          .where(eq(events.id, existing.id))
          .returning()
        updatedEvent = updated!
      } catch (error) {
        if (storedImage) {
          try {
            await deletePrivateObject(storedImage.key)
          } catch (cleanupError) {
            logger.warn(
              { errorName: errorName(cleanupError), eventId: existing.id },
              'Unattached replacement image cleanup failed',
            )
          }
        }
        throw error
      }

      const imageChanged = Boolean(storedImage || parsed.data.removeImage)
      if (imageChanged && existing.imageKey) {
        try {
          await deletePrivateObject(existing.imageKey)
        } catch (error) {
          logger.warn(
            { errorName: errorName(error), eventId: existing.id },
            'Replaced event image cleanup failed',
          )
        }
      }

      return ok(c, { event: toPublicEvent(updatedEvent) })
    },
  )

  app.delete('/v1/events/:id', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const parsedId = z.string().uuid().safeParse(c.req.param('id'))
    if (!parsedId.success) return fail(c, 'VALIDATION_ERROR', 'Invalid event ID.', 400)
    const [existing] = await db.select().from(events).where(eq(events.id, parsedId.data)).limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Event not found.', 404)

    const [member] = await db
      .select({ role: masjidMembers.role })
      .from(masjidMembers)
      .where(
        and(
          eq(masjidMembers.userId, session.userId),
          eq(masjidMembers.masjidId, existing.masjidId),
        ),
      )
      .limit(1)
    if (!canManageMasjid(member?.role)) {
      return fail(c, 'FORBIDDEN', 'Masjid owner or manager role required.', 403)
    }
    if (existing.status !== 'active') {
      return fail(c, 'EVENT_ALREADY_ARCHIVED', 'This event is already archived.', 409)
    }

    const [archived] = await db
      .update(events)
      .set({ status: 'archived' })
      .where(and(eq(events.id, existing.id), eq(events.status, 'active')))
      .returning({ id: events.id, status: events.status })
    if (!archived) return fail(c, 'EVENT_ALREADY_ARCHIVED', 'This event is already archived.', 409)

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: 'event.archived',
      entityType: 'event',
      entityId: existing.id,
      before: { status: existing.status, hasImage: Boolean(existing.imageKey) },
      after: {
        status: archived.status,
        givingHistoryPreserved: true,
        imageRemainsPrivate: Boolean(existing.imageKey),
      },
    })

    return ok(c, {
      event: archived,
      givingHistoryPreserved: true,
      imageRemainsPrivate: Boolean(existing.imageKey),
    })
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
    if (!canManageMasjid(member?.role)) {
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
