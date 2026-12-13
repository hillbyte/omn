import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { isValidPhoneNumber } from 'libphonenumber-js/max'
import { randomUUID } from 'node:crypto'
import { and, asc, count, desc, eq, ne, sql } from 'drizzle-orm'
import {
  db,
  users,
  masjids,
  masjidMembers,
  masjidInvitations,
  paymentMethods,
  events,
  verificationCases,
  verificationDocuments,
  type PrayerTimesConfig,
} from '@workspace/db'
import { ok, paginated, fail, parsePagination } from '../../lib/response'
import { getSession } from '../../lib/auth'
import { haversineKm } from '../../lib/geo'
import { lookupCountryFromCoordinates } from '../../lib/nominatim'
import { getProgramNightStrips } from '../../lib/fund-summary'
import { getEventFundingSummaries } from '../../lib/event-funding'
import { writeAuditLog } from '../../lib/audit'
import { logger } from '../../lib/logger'
import {
  deletePrivateObject,
  getPrivateObject,
  ObjectStorageConfigurationError,
  putPrivateObject,
} from '../../lib/object-storage'
import { escapeEmailHtml, publicAppUrl, sendTransactionalEmail } from '../../lib/email'
import { toPublicEvent } from '../../lib/event-images'
import { MAX_MASJID_IMAGE_BYTES, MasjidImageValidationError, storeMasjidImage } from '../../lib/masjid-images'

const MAX_VERIFICATION_DOCUMENT_BYTES = 3 * 1024 * 1024

const e164PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{6,14}$/, 'Enter a valid international phone number.')
  .refine((value) => isValidPhoneNumber(value), 'Enter a valid phone number for its country code.')

const createMasjidSchema = z.object({
  name: z.string().min(3).max(200),
  city: z.string().min(2).max(120),
  country: z.string().min(2).max(80).default('India'),
  address: z.string().min(5).max(500),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  osmPlaceId: z.string().max(120).optional(),
  phone: e164PhoneSchema.optional(),
  whatsapp: e164PhoneSchema.optional(),
  email: z.string().email().optional(),
  description: z.string().max(1500).optional(),
  upiId: z.string().max(120).optional(),
})

const prayerTimesSchema = z.object({
  fajr: z.object({ adhan: z.string().min(4), jamaat: z.string().min(4) }),
  dhuhr: z.object({ adhan: z.string().min(4), jamaat: z.string().min(4) }),
  asr: z.object({ adhan: z.string().min(4), jamaat: z.string().min(4) }),
  maghrib: z.object({ adhan: z.string().min(4), jamaat: z.string().min(4) }),
  isha: z.object({ adhan: z.string().min(4), jamaat: z.string().min(4) }),
  jummah: z.object({ khutbah: z.string().min(4), jamaat: z.string().min(4) }),
  method: z.string().max(160).optional(),
})

const paymentMethodSchema = z.object({
  type: z.enum(['upi', 'bank', 'gateway_razorpay', 'gateway_stripe', 'link']),
  label: z.string().min(2).max(160),
  details: z.object({
    upiId: z.string().optional(),
    payeeName: z.string().optional(),
    accountName: z.string().optional(),
    accountNumber: z.string().optional(),
    ifsc: z.string().optional(),
    bankName: z.string().optional(),
    paymentUrl: z.string().url().optional(),
    gatewayAccountId: z.string().optional(),
  }),
})

const masjidInvitationSchema = z.object({
  email: z.string().email().max(255),
})

const nearbyMasjidCitiesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})

const ownerRegistrationLimitMessage =
  'Your account can register one masjid. You can still volunteer with other masjids after their owners invite you.'

const masjidProfileUpdateSchema = z
  .object({
    name: z.string().trim().min(3).max(200).optional(),
    country: z.string().trim().min(2).max(80).optional(),
    city: z.string().trim().min(2).max(120).optional(),
    address: z.string().trim().min(5).max(500).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    timezone: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat('en-US', { timeZone: value })
          return true
        } catch {
          return false
        }
      }, 'Use a valid IANA timezone such as Asia/Kolkata.')
      .optional(),
    phone: e164PhoneSchema.nullable().optional(),
    whatsapp: e164PhoneSchema.nullable().optional(),
    email: z.string().trim().email().max(255).nullable().optional(),
    description: z.string().trim().max(1500).nullable().optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Change at least one profile field.',
  })
  .superRefine((body, context) => {
    if ((body.lat === undefined) !== (body.lng === undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Update latitude and longitude together.',
        path: ['lat'],
      })
    }
  })

function canManageMasjid(role: string | null | undefined): boolean {
  return role === 'owner' || role === 'manager'
}

function masjidImageUrl(masjidId: string, updatedAt: Date | null): string {
  return `/api/v1/masjids/${masjidId}/image?v=${updatedAt?.getTime() ?? 0}`
}

function toSlug(name: string, city: string): string {
  const base = `${name}-${city}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 140)
  return `${base}-${Math.random().toString(36).slice(2, 6)}`
}

function detectDocumentMime(bytes: Uint8Array): 'application/pdf' | 'image/jpeg' | 'image/png' | null {
  if (Buffer.from(bytes.subarray(0, 5)).toString('ascii') === '%PDF-') return 'application/pdf'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (pngSignature.every((value, index) => bytes[index] === value)) return 'image/png'
  return null
}

function extensionMatchesMime(
  fileName: string,
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png',
): boolean {
  const extension = fileName.toLowerCase().split('.').pop()
  if (mimeType === 'application/pdf') return extension === 'pdf'
  if (mimeType === 'image/jpeg') return extension === 'jpg' || extension === 'jpeg'
  return extension === 'png'
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError'
}

export function registerMasjidRoutes(app: Hono) {
  // Country lookup is called only after a visitor explicitly chooses Near me.
  // Coordinates are used for this response and are never written to a profile.
  app.post('/v1/masjids/nearby-cities', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = nearbyMasjidCitiesSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'INVALID_LOCATION', 'Provide a valid latitude and longitude.', 400)
    }

    let country: string
    try {
      country = await lookupCountryFromCoordinates(parsed.data.lat, parsed.data.lng)
    } catch (error) {
      logger.warn({ errorName: errorName(error) }, 'OpenStreetMap country lookup failed')
      return fail(
        c,
        'COUNTRY_LOOKUP_UNAVAILABLE',
        'We could not identify your country right now. Nearby masjid search can still continue.',
        503,
      )
    }

    const rows = await db
      .select({ city: masjids.city })
      .from(masjids)
      .where(
        and(
          ne(masjids.status, 'suspended'),
          sql`lower(trim(${masjids.country})) = lower(trim(${country}))`,
        ),
      )
      .groupBy(masjids.city)
      .orderBy(desc(count()), asc(masjids.city))
      .limit(12)
    const cities = [...new Set(rows.map((row) => row.city.trim()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    )
    const displayCities = [
      ...new Set(
        cities.map((city) =>
          city
            .toLocaleLowerCase('en')
            .replace(/(^|[\s-])\p{L}/gu, (letter) => letter.toLocaleUpperCase('en')),
        ),
      ),
    ]
    return ok(c, { country, cities: displayCities })
  })

  // Public Near-Me discovery ranked by tonight's shortage
  app.get('/v1/masjids', async (c) => {
    const query = c.req.query()
    const { limit, offset } = parsePagination(query)
    const search = (query['q'] ?? '').trim().toLowerCase()
    const city = (query['city'] ?? '').trim().toLowerCase()
    const verifiedOnly = query['verifiedOnly'] === 'true'
    const shortageOnly = query['shortageOnly'] === 'true'
    const lat = query['lat'] ? Number(query['lat']) : null
    const lng = query['lng'] ? Number(query['lng']) : null
    const radiusKm = query['radiusKm'] ? Number(query['radiusKm']) : null
    const hasValidOrigin =
      lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng) &&
      lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180

    const rows = await db
      .select()
      .from(masjids)
      .where(ne(masjids.status, 'suspended'))

    const strips = await getProgramNightStrips(rows.map((r) => r.id))

    let enriched = rows.map((m) => {
      const strip = strips.get(m.id) ?? null
      const distanceKm =
        hasValidOrigin && lat !== null && lng !== null
          ? haversineKm(lat, lng, m.lat, m.lng)
          : null

      return {
        id: m.id,
        name: m.name,
        slug: m.slug,
        country: m.country,
        city: m.city,
        address: m.address,
        lat: m.lat,
        lng: m.lng,
        status: m.status,
        verified: m.status === 'verified',
        distanceKm,
        tonight: strip?.tonight ?? null,
        tonightShortageMinor: strip?.tonight?.shortageMinor ?? 0,
        currency: strip?.currency ?? 'INR',
        programTitle: strip?.title ?? null,
        eventId: strip?.eventId ?? null,
        nightStripPreview: strip?.days.map((d) => ({
          dayNumber: d.dayNumber,
          isTonight: d.isTonight,
          confirmedPct: d.confirmedPct,
          fundedPct: d.fundedPct,
        })) ?? [],
      }
    })

    if (search) {
      enriched = enriched.filter(
        (m) =>
          m.name.toLowerCase().includes(search) ||
          m.city.toLowerCase().includes(search) ||
          m.address.toLowerCase().includes(search),
      )
    }
    if (city) {
      enriched = enriched.filter((m) => m.city.toLowerCase().includes(city))
    }
    if (verifiedOnly) {
      enriched = enriched.filter((m) => m.verified)
    }
    if (shortageOnly) {
      enriched = enriched.filter((m) => m.tonightShortageMinor > 0)
    }
    if (radiusKm && Number.isFinite(radiusKm) && lat !== null && lng !== null) {
      enriched = enriched.filter((m) => (m.distanceKm ?? Infinity) <= radiusKm)
    }

    // When visitors share a location, show the closest masjids first. Otherwise
    // keep prioritizing tonight's open need, then verified profiles.
    enriched.sort((a, b) => {
      if (hasValidOrigin && a.distanceKm !== b.distanceKm) {
        return (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity)
      }
      if (b.tonightShortageMinor !== a.tonightShortageMinor) {
        return b.tonightShortageMinor - a.tonightShortageMinor
      }
      if (a.verified !== b.verified) return a.verified ? -1 : 1
      if (a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm
      }
      return a.name.localeCompare(b.name)
    })

    const total = enriched.length
    const page = enriched.slice(offset, offset + limit)
    return paginated(c, page, { total, limit, offset })
  })

  // Masjid detail by slug
  app.get('/v1/masjids/:slug', async (c) => {
    const slug = c.req.param('slug')
    const [masjid] = await db.select().from(masjids).where(eq(masjids.slug, slug)).limit(1)
    if (!masjid) {
      return fail(c, 'NOT_FOUND', 'Masjid not found.', 404)
    }

    const webSession = await getSession(c, 'web')
    let isMember = false
    let memberRole: string | null = null
    if (webSession) {
      const [member] = await db
        .select()
        .from(masjidMembers)
        .where(and(eq(masjidMembers.userId, webSession.userId), eq(masjidMembers.masjidId, masjid.id)))
        .limit(1)
      isMember = Boolean(member)
      memberRole = member?.role ?? null
    }
    const canManage = canManageMasjid(memberRole)

    const strips = await getProgramNightStrips([masjid.id])
    const nightStrip = strips.get(masjid.id) ?? null

    const masjidEvents = await db
      .select()
      .from(events)
      .where(
        canManage
          ? eq(events.masjidId, masjid.id)
          : and(eq(events.masjidId, masjid.id), eq(events.status, 'active')),
      )
      .orderBy(desc(events.createdAt))
    const funding = await getEventFundingSummaries(masjidEvents.map((event) => event.id))
    const publicMasjidEvents = masjidEvents.map((event) => ({
      ...toPublicEvent(event),
      funding: funding.get(event.id) ?? null,
    }))

    const allMethods = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.masjidId, masjid.id))
      .orderBy(desc(paymentMethods.createdAt))

    // Rule: Changing a payment method hides payments until an admin re-approves.
    const hasPendingPaymentChange = allMethods.some((pm) => pm.status === 'pending')
    const publicPaymentMethods = hasPendingPaymentChange || masjid.status !== 'verified'
      ? []
      : allMethods.filter((pm) => pm.status === 'verified')

    const [latestCase] = canManage
      ? await db
          .select()
          .from(verificationCases)
          .where(eq(verificationCases.masjidId, masjid.id))
          .orderBy(desc(verificationCases.createdAt))
          .limit(1)
      : []

    // Rule: Masjid phone and WhatsApp are hidden until the masjid is verified.
    const canSeeContact = masjid.status === 'verified' || canManage

    return ok(c, {
      masjid: {
        id: masjid.id,
        name: masjid.name,
        slug: masjid.slug,
        country: masjid.country,
        city: masjid.city,
        address: masjid.address,
        lat: masjid.lat,
        lng: masjid.lng,
        osmPlaceId: masjid.osmPlaceId,
        timezone: masjid.timezone,
        status: masjid.status,
        verified: masjid.status === 'verified',
        imageUrl: masjid.profileImageKey
          ? masjidImageUrl(masjid.id, masjid.profileImageUpdatedAt)
          : null,
        phone: canSeeContact ? masjid.phone : null,
        whatsapp: canSeeContact ? masjid.whatsapp : null,
        email: canSeeContact ? masjid.email : null,
        description: masjid.description,
        prayerTimes: masjid.prayerTimes,
      },
      nightStrip,
      events: publicMasjidEvents,
      paymentMethods: canManage ? allMethods : publicPaymentMethods,
      isMember,
      verificationCase: canManage ? latestCase ?? null : null,
      canManage,
      paymentsPausedForReview: hasPendingPaymentChange || masjid.status !== 'verified',
    })
  })

  // Update profile fields. Identity, location, and public contact edits re-open
  // the existing verification case and pause public contact/payment details.
  app.patch('/v1/masjids/:id/profile', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const parsedMasjidId = z.string().uuid().safeParse(c.req.param('id'))
    if (!parsedMasjidId.success) return fail(c, 'VALIDATION_ERROR', 'Invalid masjid ID.', 400)
    const masjidId = parsedMasjidId.data
    const [member] = await db
      .select({ role: masjidMembers.role })
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!canManageMasjid(member?.role)) {
      return fail(c, 'FORBIDDEN', 'Masjid owner or manager role required.', 403)
    }

    const [existing] = await db.select().from(masjids).where(eq(masjids.id, masjidId)).limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Masjid not found.', 404)
    if (existing.status === 'suspended') {
      return fail(c, 'MASJID_SUSPENDED', 'Contact OMN support before changing a suspended profile.', 409)
    }

    const body = await c.req.json().catch(() => null)
    const parsed = masjidProfileUpdateSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Check the profile details and try again.', 400, parsed.error.flatten())
    }

    const changedFields = (Object.keys(parsed.data) as (keyof typeof parsed.data)[]).filter(
      (key) => parsed.data[key] !== undefined && !Object.is(parsed.data[key], existing[key]),
    )
    if (changedFields.length === 0) {
      return fail(c, 'NO_PROFILE_CHANGES', 'The profile already has these values.', 400)
    }

    const verificationSensitiveFields = new Set([
      'name',
      'country',
      'city',
      'address',
      'lat',
      'lng',
      'timezone',
      'phone',
      'whatsapp',
      'email',
    ])
    const requiresReview = changedFields.some((key) => verificationSensitiveFields.has(key))
    const now = new Date()

    const updated = await db.transaction(async (tx) => {
      const [saved] = await tx
        .update(masjids)
        .set({
          ...parsed.data,
          ...(requiresReview ? { status: 'pending' } : {}),
          updatedAt: now,
        })
        .where(eq(masjids.id, masjidId))
        .returning()
      if (!saved) throw new Error('Masjid profile could not be saved.')

      if (requiresReview) {
        const [latestCase] = await tx
          .select()
          .from(verificationCases)
          .where(eq(verificationCases.masjidId, masjidId))
          .orderBy(desc(verificationCases.createdAt))
          .limit(1)

        if (latestCase) {
          await tx
            .update(verificationCases)
            .set({
              status: 'submitted',
              submittedAt: now,
              reviewedBy: null,
              reviewedAt: null,
              rejectionReason: null,
              updatedAt: now,
            })
            .where(eq(verificationCases.id, latestCase.id))
        } else {
          await tx.insert(verificationCases).values({
            masjidId,
            status: 'submitted',
            submittedAt: now,
            updatedAt: now,
          })
        }
      }

      return saved
    })

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: requiresReview ? 'masjid.profile_submitted_for_review' : 'masjid.profile_updated',
      entityType: 'masjid',
      entityId: masjidId,
      before: { changedFields, status: existing.status },
      after: {
        changedFields,
        status: updated.status,
        verificationReviewRequired: requiresReview,
      },
    })

    return ok(c, {
      masjid: {
        id: updated.id,
        slug: updated.slug,
        name: updated.name,
        country: updated.country,
        city: updated.city,
        address: updated.address,
        lat: updated.lat,
        lng: updated.lng,
        timezone: updated.timezone,
        phone: updated.phone,
        whatsapp: updated.whatsapp,
        email: updated.email,
        description: updated.description,
        status: updated.status,
        imageUrl: updated.profileImageKey
          ? masjidImageUrl(updated.id, updated.profileImageUpdatedAt)
          : null,
      },
      verificationReviewRequired: requiresReview,
    })
  })

  app.get('/v1/masjids/:id/image', async (c) => {
    const parsedId = z.string().uuid().safeParse(c.req.param('id'))
    if (!parsedId.success) return fail(c, 'NOT_FOUND', 'Masjid image not found.', 404)
    const masjidId = parsedId.data
    const [masjid] = await db
      .select({
        status: masjids.status,
        imageKey: masjids.profileImageKey,
        imageMimeType: masjids.profileImageMimeType,
        imageSizeBytes: masjids.profileImageSizeBytes,
      })
      .from(masjids)
      .where(eq(masjids.id, masjidId))
      .limit(1)
    if (
      !masjid ||
      masjid.status === 'suspended' ||
      !masjid.imageKey?.startsWith(`masjid-images/${masjidId}/`) ||
      !masjid.imageMimeType ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(masjid.imageMimeType)
    ) {
      return fail(c, 'NOT_FOUND', 'Masjid image not found.', 404)
    }

    try {
      const bytes = await getPrivateObject(masjid.imageKey)
      const responseBody = new Uint8Array(bytes.byteLength)
      responseBody.set(bytes)
      return c.body(responseBody, 200, {
        'Content-Type': masjid.imageMimeType,
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
      })
    } catch (error) {
      if (error instanceof ObjectStorageConfigurationError) {
        return fail(c, 'STORAGE_NOT_CONFIGURED', error.message, 503)
      }
      logger.error({ errorName: errorName(error), masjidId }, 'Masjid profile image could not be loaded')
      return fail(c, 'STORAGE_ERROR', 'Masjid image is temporarily unavailable.', 502)
    }
  })

  app.post(
    '/v1/masjids/:id/profile-image',
    bodyLimit({
      maxSize: MAX_MASJID_IMAGE_BYTES + 64 * 1024,
      onError: (c) => fail(c, 'FILE_TOO_LARGE', 'Choose a profile image up to 3 MB.', 413),
    }),
    async (c) => {
      const session = await getSession(c, 'web')
      if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

      const parsedMasjidId = z.string().uuid().safeParse(c.req.param('id'))
      if (!parsedMasjidId.success) return fail(c, 'VALIDATION_ERROR', 'Invalid masjid ID.', 400)
      const masjidId = parsedMasjidId.data
      const [member] = await db
        .select({ role: masjidMembers.role })
        .from(masjidMembers)
        .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
        .limit(1)
      if (!canManageMasjid(member?.role)) {
        return fail(c, 'FORBIDDEN', 'Masjid owner or manager role required.', 403)
      }

      const form = await c.req.formData().catch(() => null)
      const file = form?.get('file')
      if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
        return fail(c, 'VALIDATION_ERROR', 'Choose a JPEG, PNG, or WebP profile image.', 400)
      }

      const [existing] = await db.select().from(masjids).where(eq(masjids.id, masjidId)).limit(1)
      if (!existing) return fail(c, 'NOT_FOUND', 'Masjid not found.', 404)

      let storedImage: Awaited<ReturnType<typeof storeMasjidImage>>
      try {
        storedImage = await storeMasjidImage(masjidId, file)
      } catch (error) {
        if (error instanceof MasjidImageValidationError) {
          const code = error.status === 413 ? 'FILE_TOO_LARGE' : 'INVALID_IMAGE'
          return fail(c, code, error.message, error.status)
        }
        if (error instanceof ObjectStorageConfigurationError) {
          return fail(c, 'STORAGE_NOT_CONFIGURED', error.message, 503)
        }
        logger.error({ errorName: errorName(error), masjidId }, 'Masjid profile image upload failed')
        return fail(c, 'STORAGE_ERROR', 'Could not store the profile image.', 502)
      }

      try {
        const [updated] = await db
          .update(masjids)
          .set({
            profileImageKey: storedImage.key,
            profileImageMimeType: storedImage.mimeType,
            profileImageSizeBytes: storedImage.sizeBytes,
            profileImageUpdatedAt: storedImage.updatedAt,
            updatedAt: new Date(),
          })
          .where(eq(masjids.id, masjidId))
          .returning()
        if (!updated) throw new Error('Masjid profile could not be updated.')
      } catch (error) {
        try {
          await deletePrivateObject(storedImage.key)
        } catch (cleanupError) {
          logger.warn({ errorName: errorName(cleanupError), masjidId }, 'Unattached profile image cleanup failed')
        }
        throw error
      }

      if (existing.profileImageKey?.startsWith(`masjid-images/${masjidId}/`)) {
        try {
          await deletePrivateObject(existing.profileImageKey)
        } catch (error) {
          logger.warn({ errorName: errorName(error), masjidId }, 'Replaced profile image cleanup failed')
        }
      }

      await writeAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        action: 'masjid.profile_image_uploaded',
        entityType: 'masjid',
        entityId: masjidId,
        before: { hasProfileImage: Boolean(existing.profileImageKey) },
        after: { hasProfileImage: true, mimeType: storedImage.mimeType, sizeBytes: storedImage.sizeBytes },
      })

      return ok(c, {
        imageUrl: masjidImageUrl(masjidId, storedImage.updatedAt),
        sizeBytes: storedImage.sizeBytes,
      })
    },
  )

  app.delete('/v1/masjids/:id/profile-image', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const parsedMasjidId = z.string().uuid().safeParse(c.req.param('id'))
    if (!parsedMasjidId.success) return fail(c, 'VALIDATION_ERROR', 'Invalid masjid ID.', 400)
    const masjidId = parsedMasjidId.data
    const [member] = await db
      .select({ role: masjidMembers.role })
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!canManageMasjid(member?.role)) {
      return fail(c, 'FORBIDDEN', 'Masjid owner or manager role required.', 403)
    }

    const [existing] = await db.select().from(masjids).where(eq(masjids.id, masjidId)).limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Masjid not found.', 404)
    if (!existing.profileImageKey) {
      return fail(c, 'NOT_FOUND', 'This masjid has no profile image.', 404)
    }

    await db
      .update(masjids)
      .set({
        profileImageKey: null,
        profileImageMimeType: null,
        profileImageSizeBytes: null,
        profileImageUpdatedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(masjids.id, masjidId))

    try {
      if (existing.profileImageKey.startsWith(`masjid-images/${masjidId}/`)) {
        await deletePrivateObject(existing.profileImageKey)
      }
    } catch (error) {
      logger.warn({ errorName: errorName(error), masjidId }, 'Removed profile image cleanup failed')
    }

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: 'masjid.profile_image_removed',
      entityType: 'masjid',
      entityId: masjidId,
      before: { hasProfileImage: true },
      after: { hasProfileImage: false },
    })

    return ok(c, { removed: true })
  })

  // Create new masjid + verification case (requires signed-in manager)
  app.post('/v1/masjids', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) {
      return fail(c, 'UNAUTHORIZED', 'Sign in to register a masjid.', 401)
    }

    const [ownedMasjid] = await db
      .select({ id: masjidMembers.id })
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.role, 'owner')))
      .limit(1)
    if (ownedMasjid) {
      return fail(c, 'MASJID_OWNER_LIMIT', ownerRegistrationLimitMessage, 409)
    }

    const body = await c.req.json().catch(() => null)
    const parsed = createMasjidSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Please check all required masjid fields.', 400, parsed.error.flatten())
    }

    const d = parsed.data
    // Duplicate masjid check by location (< 0.25km) and similar name
    const existing = await db.select().from(masjids)
    const dup = existing.find(
      (m) =>
        haversineKm(d.lat, d.lng, m.lat, m.lng) < 0.25 &&
        m.name.toLowerCase().includes(d.name.toLowerCase().slice(0, 8)),
    )
    if (dup) {
      return fail(
        c,
        'DUPLICATE_MASJID',
        `A masjid named "${dup.name}" already exists at this location.`,
        409,
      )
    }

    const defaultPrayers: PrayerTimesConfig = {
      fajr: { adhan: '05:15', jamaat: '05:35' },
      dhuhr: { adhan: '12:25', jamaat: '13:00' },
      asr: { adhan: '15:50', jamaat: '16:15' },
      maghrib: { adhan: '18:20', jamaat: '18:25' },
      isha: { adhan: '19:40', jamaat: '20:15' },
      jummah: { khutbah: '13:00', jamaat: '13:30' },
      method: 'Calculated defaults — update jamaat times anytime',
    }

    const registration = await db.transaction(async (tx) => {
      // Serialize registrations for this account so simultaneous requests cannot
      // both pass the one-owner check. Existing memberships are never rewritten.
      const [account] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, session.userId))
        .for('update')
        .limit(1)
      if (!account) return { kind: 'account_missing' as const }

      const [existingOwner] = await tx
        .select({ id: masjidMembers.id })
        .from(masjidMembers)
        .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.role, 'owner')))
        .limit(1)
      if (existingOwner) return { kind: 'owner_limit' as const }

      const [created] = await tx
        .insert(masjids)
        .values({
          name: d.name.trim(),
          slug: toSlug(d.name, d.city),
          country: d.country.trim(),
          city: d.city.trim(),
          address: d.address.trim(),
          lat: d.lat,
          lng: d.lng,
          osmPlaceId: d.osmPlaceId ?? null,
          status: 'pending',
          phone: d.phone ?? null,
          whatsapp: d.whatsapp ?? null,
          email: d.email ?? session.email,
          description: d.description ?? null,
          prayerTimes: defaultPrayers,
        })
        .returning()
      if (!created) throw new Error('Could not create the masjid.')

      await tx.insert(masjidMembers).values({
        userId: session.userId,
        masjidId: created.id,
        role: 'owner',
      })

      const [vCase] = await tx
        .insert(verificationCases)
        .values({
          masjidId: created.id,
          status: 'submitted',
          submittedAt: new Date(),
        })
        .returning()
      if (!vCase) throw new Error('Could not create the verification case.')

      if (d.upiId) {
        await tx.insert(paymentMethods).values({
          masjidId: created.id,
          type: 'upi',
          label: 'Primary UPI',
          details: { upiId: d.upiId.trim(), payeeName: d.name.trim() },
          status: 'pending',
        })
      }

      return { kind: 'created' as const, created, vCase }
    })

    if (registration.kind === 'owner_limit') {
      return fail(c, 'MASJID_OWNER_LIMIT', ownerRegistrationLimitMessage, 409)
    }
    if (registration.kind === 'account_missing') {
      return fail(c, 'UNAUTHORIZED', 'Your account is no longer available. Sign in again.', 401)
    }

    const { created, vCase } = registration
    return ok(c, { masjid: created, verificationCase: vCase }, 201)
  })

  // Invite a registered account to manage this masjid. Only the masjid owner can invite.
  app.post('/v1/masjids/:id/invitations', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const [ownerMembership] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!ownerMembership || ownerMembership.role !== 'owner') {
      return fail(c, 'FORBIDDEN', 'Only the masjid owner can invite volunteers.', 403)
    }

    const body = await c.req.json().catch(() => null)
    const parsed = masjidInvitationSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Enter the email address of a registered account.', 400)
    }

    const email = parsed.data.email.toLowerCase().trim()
    const [invitee] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1)
    if (!invitee) {
      return fail(c, 'ACCOUNT_NOT_FOUND', 'No registered account uses that email address.', 404)
    }
    if (invitee.id === session.userId) {
      return fail(c, 'ALREADY_A_MEMBER', 'You already belong to this masjid.', 409)
    }

    const [existingMembership] = await db
      .select({ id: masjidMembers.id })
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, invitee.id), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (existingMembership) {
      return fail(c, 'ALREADY_A_MEMBER', 'This account already belongs to the masjid.', 409)
    }

    const [invitation] = await db
      .insert(masjidInvitations)
      .values({ userId: invitee.id, masjidId, invitedBy: session.userId })
      .onConflictDoNothing()
      .returning()
    if (!invitation) {
      return fail(c, 'INVITATION_EXISTS', 'This account already has a pending invitation.', 409)
    }

    const [masjid] = await db
      .select({ name: masjids.name })
      .from(masjids)
      .where(eq(masjids.id, masjidId))
      .limit(1)

    let emailSent = false
    try {
      const dashboardUrl = publicAppUrl('/dashboard')
      await sendTransactionalEmail({
        to: invitee.email,
        subject: `You have been invited to volunteer with ${masjid?.name ?? 'a masjid'}`,
        text: `${session.name} invited you to volunteer with ${masjid?.name ?? 'a masjid'} on Open Masjid Network. Sign in with your own account and accept the invitation from your dashboard: ${dashboardUrl}\n\nYour account can be invited to help with multiple masjids.`,
        html: `<!doctype html><html><body style="margin:0;background:#f4f6ef;padding:32px;font-family:Arial,sans-serif;color:#123c32"><main style="max-width:560px;margin:auto;background:#fff;border:1px solid #dce5d9;border-radius:18px;padding:32px"><p style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#547468">Open Masjid Network</p><h1 style="font-size:25px">Volunteer invitation</h1><p style="line-height:1.6">${escapeEmailHtml(session.name)} invited you to volunteer with ${escapeEmailHtml(masjid?.name ?? 'a masjid')}.</p><p style="margin:28px 0"><a href="${escapeEmailHtml(dashboardUrl)}" style="display:inline-block;background:#124b3c;color:#fff;text-decoration:none;padding:13px 20px;border-radius:10px;font-weight:700">Open your dashboard</a></p><p style="font-size:13px;color:#597066">Sign in with your own account to accept. Volunteers can help with multiple masjids.</p></main></body></html>`,
      })
      emailSent = true
    } catch (error) {
      logger.warn(
        { errorName: errorName(error), masjidId, invitationId: invitation.id },
        'Masjid manager invitation email was not sent',
      )
    }

    return ok(
      c,
      { invitation: { id: invitation.id, email: invitee.email, status: invitation.status }, emailSent },
      201,
    )
  })

  // Owners can review pending invitations for only their own masjid.
  app.get('/v1/masjids/:id/invitations', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const [membership] = await db
      .select({ role: masjidMembers.role })
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!membership || membership.role !== 'owner') {
      return fail(c, 'FORBIDDEN', 'Only the masjid owner can view invitations.', 403)
    }

    const invitations = await db
      .select({
        id: masjidInvitations.id,
        email: users.email,
        name: users.name,
        createdAt: masjidInvitations.createdAt,
      })
      .from(masjidInvitations)
      .innerJoin(users, eq(masjidInvitations.userId, users.id))
      .where(
        and(
          eq(masjidInvitations.masjidId, masjidId),
          eq(masjidInvitations.status, 'pending'),
        ),
      )
      .orderBy(desc(masjidInvitations.createdAt))

    return ok(c, { invitations })
  })

  // Acceptance is bound to both the invitation's target account and masjid.
  app.post('/v1/masjid-invitations/:id/accept', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in to accept this invitation.', 401)

    const invitationId = z.string().uuid().safeParse(c.req.param('id'))
    if (!invitationId.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invitation not found.', 400)
    }

    const accepted = await db.transaction(async (tx) => {
      const [invitation] = await tx
        .update(masjidInvitations)
        .set({ status: 'accepted', acceptedAt: new Date() })
        .where(
          and(
            eq(masjidInvitations.id, invitationId.data),
            eq(masjidInvitations.userId, session.userId),
            eq(masjidInvitations.status, 'pending'),
          ),
        )
        .returning({ id: masjidInvitations.id, masjidId: masjidInvitations.masjidId })
      if (!invitation) return null

      await tx
        .insert(masjidMembers)
        .values({ userId: session.userId, masjidId: invitation.masjidId, role: 'manager' })
        .onConflictDoNothing()

      return invitation
    })

    if (!accepted) {
      const [existing] = await db
        .select({
          masjidId: masjidInvitations.masjidId,
          status: masjidInvitations.status,
        })
        .from(masjidInvitations)
        .where(
          and(
            eq(masjidInvitations.id, invitationId.data),
            eq(masjidInvitations.userId, session.userId),
          ),
        )
        .limit(1)
      if (!existing) return fail(c, 'NOT_FOUND', 'Invitation not found for this account.', 404)
      if (existing.status === 'accepted') {
        return ok(c, { masjidId: existing.masjidId, status: 'accepted' })
      }
      return fail(c, 'INVITATION_UNAVAILABLE', 'This invitation is no longer available.', 409)
    }

    return ok(c, { masjidId: accepted.masjidId, status: 'accepted' })
  })

  // Update prayer times
  app.patch('/v1/masjids/:id/prayer-times', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!canManageMasjid(member?.role)) {
      return fail(c, 'FORBIDDEN', 'Manager or owner role required.', 403)
    }

    const body = await c.req.json().catch(() => null)
    const parsed = prayerTimesSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid prayer times format.', 400)
    }

    const [existing] = await db
      .select({ prayerTimes: masjids.prayerTimes })
      .from(masjids)
      .where(eq(masjids.id, masjidId))
      .limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Masjid not found.', 404)

    const [updated] = await db
      .update(masjids)
      .set({ prayerTimes: parsed.data, updatedAt: new Date() })
      .where(eq(masjids.id, masjidId))
      .returning()

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: 'masjid.prayer_times_updated',
      entityType: 'masjid',
      entityId: masjidId,
      before: existing.prayerTimes,
      after: updated?.prayerTimes,
    })

    return ok(c, { masjid: updated })
  })

  // Add / update payment method -> triggers re-verification + audit log
  app.post('/v1/masjids/:id/payment-methods', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!canManageMasjid(member?.role)) {
      return fail(c, 'FORBIDDEN', 'Masjid owner or volunteer role required.', 403)
    }

    const body = await c.req.json().catch(() => null)
    const parsed = paymentMethodSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid payment method details.', 400)
    }

    const [created] = await db
      .insert(paymentMethods)
      .values({
        masjidId,
        type: parsed.data.type,
        label: parsed.data.label,
        details: parsed.data.details,
        status: 'pending',
      })
      .returning()

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: 'payment_method.submitted_for_review',
      entityType: 'payment_method',
      entityId: created.id,
      after: { type: created.type, label: created.label, status: 'pending' },
    })

    return ok(c, { paymentMethod: created }, 201)
  })

  // List verification documents for a masjid (owner/manager only)
  app.get('/v1/masjids/:id/documents', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!canManageMasjid(member?.role)) {
      return fail(c, 'FORBIDDEN', 'Volunteer or owner role required.', 403)
    }

    const [vCase] = await db
      .select()
      .from(verificationCases)
      .where(eq(verificationCases.masjidId, masjidId))
      .orderBy(desc(verificationCases.createdAt))
      .limit(1)

    if (!vCase) {
      return ok(c, { verificationCase: null, documents: [] })
    }

    const docs = await db
      .select()
      .from(verificationDocuments)
      .where(eq(verificationDocuments.caseId, vCase.id))
      .orderBy(desc(verificationDocuments.uploadedAt))

    return ok(c, {
      verificationCase: vCase,
      documents: docs.map(({ storageKey: _storageKey, ...document }) => document),
    })
  })

  // Stream a private verification document to an authorized manager or MFA-verified reviewer.
  app.get('/v1/masjids/:id/documents/:docId/file', async (c) => {
    const adminSession = await getSession(c, 'admin')
    const isAdmin = adminSession?.role === 'admin' && adminSession.mfaVerified
    const webSession = isAdmin ? null : await getSession(c, 'web')
    if (!isAdmin && !webSession) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const docId = c.req.param('docId')
    const [row] = await db
      .select({
        id: verificationDocuments.id,
        fileName: verificationDocuments.fileName,
        mimeType: verificationDocuments.mimeType,
        storageKey: verificationDocuments.storageKey,
        masjidId: verificationCases.masjidId,
      })
      .from(verificationDocuments)
      .innerJoin(verificationCases, eq(verificationDocuments.caseId, verificationCases.id))
      .where(and(eq(verificationDocuments.id, docId), eq(verificationCases.masjidId, masjidId)))
      .limit(1)

    if (!row) return fail(c, 'NOT_FOUND', 'Verification document not found.', 404)

    if (!isAdmin && webSession) {
      const [member] = await db
        .select()
        .from(masjidMembers)
        .where(and(eq(masjidMembers.userId, webSession.userId), eq(masjidMembers.masjidId, masjidId)))
        .limit(1)
      if (!canManageMasjid(member?.role)) {
        return fail(c, 'FORBIDDEN', 'Manager or owner role required.', 403)
      }
    }

    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(row.mimeType)) {
      return fail(c, 'INVALID_DOCUMENT', 'This document has an unsupported file type.', 415)
    }

    try {
      const bytes = await getPrivateObject(row.storageKey)
      const safeName = row.fileName.replace(/[\r\n"\\]/g, '_')
      return c.body(Buffer.from(bytes), 200, {
        'Content-Type': row.mimeType,
        'Content-Length': String(bytes.byteLength),
        'Content-Disposition': `inline; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      })
    } catch (error) {
      if (error instanceof ObjectStorageConfigurationError) {
        return fail(c, 'STORAGE_NOT_CONFIGURED', error.message, 503)
      }
      if (
        error &&
        typeof error === 'object' &&
        'name' in error &&
        (error.name === 'NoSuchKey' || error.name === 'NotFound')
      ) {
        return fail(c, 'DOCUMENT_FILE_MISSING', 'The stored document file was not found.', 404)
      }
      logger.error({ errorName: errorName(error), docId }, 'Private verification document could not be read')
      return fail(c, 'STORAGE_ERROR', 'Could not retrieve the private document.', 502)
    }
  })

  // Upload or replace a verification document; bytes are sent to private S3-compatible storage.
  app.post(
    '/v1/masjids/:id/documents',
    bodyLimit({
      maxSize: MAX_VERIFICATION_DOCUMENT_BYTES + 64 * 1024,
      onError: (c) =>
        fail(c, 'FILE_TOO_LARGE', 'Choose a PDF, JPG, or PNG file up to 3 MB.', 413),
    }),
    async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!canManageMasjid(member?.role)) {
      return fail(c, 'FORBIDDEN', 'Manager or owner role required.', 403)
    }

    const docSchema = z.object({
      docType: z.enum([
        'trust_registration',
        'utility_bill',
        'committee_id',
        'bank_proof',
        'other',
      ]),
      replaceDocId: z.string().uuid().optional(),
    })

    const form = await c.req.formData().catch(() => null)
    if (!form) {
      return fail(c, 'VALIDATION_ERROR', 'Send the document as a multipart file upload.', 400)
    }

    const rawFile = form.get('file')
    const rawDocType = form.get('docType')
    const rawReplaceDocId = form.get('replaceDocId')
    if (
      !rawFile ||
      typeof rawFile === 'string' ||
      typeof rawFile.arrayBuffer !== 'function' ||
      typeof rawDocType !== 'string'
    ) {
      return fail(c, 'VALIDATION_ERROR', 'Choose a PDF, JPG, or PNG document to upload.', 400)
    }

    const parsed = docSchema.safeParse({
      docType: rawDocType,
      replaceDocId:
        typeof rawReplaceDocId === 'string' && rawReplaceDocId.length > 0
          ? rawReplaceDocId
          : undefined,
    })
    if (!parsed.success) {
      return fail(
        c,
        'VALIDATION_ERROR',
        'Choose a valid document category and file.',
        400,
        parsed.error.flatten(),
      )
    }

    if (rawFile.size < 1 || rawFile.size > MAX_VERIFICATION_DOCUMENT_BYTES) {
      return fail(c, 'FILE_TOO_LARGE', 'Choose a non-empty PDF, JPG, or PNG up to 3 MB.', 413)
    }

    const fileName = rawFile.name.split(/[\\/]/).pop()?.trim() ?? ''
    if (!fileName || fileName.length > 255) {
      return fail(c, 'VALIDATION_ERROR', 'The file name must be 255 characters or fewer.', 400)
    }

    const bytes = Buffer.from(await rawFile.arrayBuffer())
    const mimeType = detectDocumentMime(bytes)
    if (!mimeType || !extensionMatchesMime(fileName, mimeType)) {
      return fail(c, 'INVALID_DOCUMENT', 'The file contents must match a PDF, JPG, or PNG file.', 415)
    }
    if (
      rawFile.type &&
      rawFile.type !== 'application/octet-stream' &&
      rawFile.type !== mimeType
    ) {
      return fail(c, 'INVALID_DOCUMENT', 'The declared file type does not match its contents.', 415)
    }

    const [existingCase] = await db
      .select()
      .from(verificationCases)
      .where(eq(verificationCases.masjidId, masjidId))
      .orderBy(desc(verificationCases.createdAt))
      .limit(1)

    let replacedDocument: typeof verificationDocuments.$inferSelect | undefined
    if (parsed.data.replaceDocId) {
      if (!existingCase) return fail(c, 'NOT_FOUND', 'Document to replace was not found.', 404)
      const [existingDocument] = await db
        .select()
        .from(verificationDocuments)
        .where(
          and(
            eq(verificationDocuments.id, parsed.data.replaceDocId),
            eq(verificationDocuments.caseId, existingCase.id),
          ),
        )
        .limit(1)
      if (!existingDocument) {
        return fail(c, 'NOT_FOUND', 'Document to replace was not found.', 404)
      }
      replacedDocument = existingDocument
    }

    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
    const storageKey = `private/verification/${masjidId}/${randomUUID()}-${safeName}`
    try {
      await putPrivateObject({ key: storageKey, body: bytes, contentType: mimeType })
    } catch (error) {
      if (error instanceof ObjectStorageConfigurationError) {
        return fail(c, 'STORAGE_NOT_CONFIGURED', error.message, 503)
      }
      logger.error({ errorName: errorName(error), masjidId }, 'Private verification document upload failed')
      return fail(c, 'STORAGE_ERROR', 'Could not store the document securely. Please try again.', 502)
    }

    let saved: {
      document: typeof verificationDocuments.$inferSelect
      verificationCase: typeof verificationCases.$inferSelect
    }
    try {
      saved = await db.transaction(async (tx) => {
        let activeCase = existingCase
        if (!activeCase) {
          const [createdCase] = await tx
            .insert(verificationCases)
            .values({ masjidId, status: 'submitted', submittedAt: new Date() })
            .returning()
          if (!createdCase) throw new Error('Could not create a verification case.')
          activeCase = createdCase
        } else if (activeCase.status === 'needs_info' || activeCase.status === 'draft') {
          const [updatedCase] = await tx
            .update(verificationCases)
            .set({ status: 'submitted', submittedAt: new Date(), updatedAt: new Date() })
            .where(eq(verificationCases.id, activeCase.id))
            .returning()
          if (updatedCase) activeCase = updatedCase
        }

        const [document] = await tx
          .insert(verificationDocuments)
          .values({
            caseId: activeCase.id,
            docType: parsed.data.docType,
            fileName,
            storageKey,
            mimeType,
            sizeBytes: bytes.byteLength,
          })
          .returning()

        if (replacedDocument) {
          await tx
            .delete(verificationDocuments)
            .where(eq(verificationDocuments.id, replacedDocument.id))
        }

        return { document, verificationCase: activeCase }
      })
    } catch (error) {
      try {
        await deletePrivateObject(storageKey)
      } catch (cleanupError) {
        logger.error(
          { errorName: errorName(cleanupError), masjidId },
          'Could not clean up an unreferenced private verification file',
        )
      }
      throw error
    }

    if (replacedDocument) {
      try {
        await deletePrivateObject(replacedDocument.storageKey)
      } catch (error) {
        logger.warn(
          { errorName: errorName(error), docId: replacedDocument.id },
          'Replaced private verification file could not be removed',
        )
      }
    }

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: parsed.data.replaceDocId ? 'document.replaced' : 'document.uploaded',
      entityType: 'verification_document',
      entityId: saved.document.id,
      after: {
        docType: saved.document.docType,
        fileName: saved.document.fileName,
        sizeBytes: saved.document.sizeBytes,
      },
    })

    try {
      await sendTransactionalEmail({
        to: session.email,
        subject: 'Verification document received',
        text: 'Your verification document was received and is available for review.',
      })
    } catch (error) {
      logger.warn({ errorName: errorName(error) }, 'Verification document receipt email was not sent')
    }

    const { storageKey: _storageKey, ...document } = saved.document
    return ok(c, { document, verificationCase: saved.verificationCase }, 201)
    },
  )

  // Delete a verification document
  app.delete('/v1/masjids/:id/documents/:docId', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const docId = c.req.param('docId')
    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!canManageMasjid(member?.role)) {
      return fail(c, 'FORBIDDEN', 'Manager or owner role required.', 403)
    }

    const [documentRow] = await db
      .select({ document: verificationDocuments })
      .from(verificationDocuments)
      .innerJoin(verificationCases, eq(verificationDocuments.caseId, verificationCases.id))
      .where(
        and(
          eq(verificationDocuments.id, docId),
          eq(verificationCases.masjidId, masjidId),
        ),
      )
      .limit(1)

    if (!documentRow) return fail(c, 'NOT_FOUND', 'Document not found.', 404)

    try {
      await deletePrivateObject(documentRow.document.storageKey)
    } catch (error) {
      if (error instanceof ObjectStorageConfigurationError) {
        return fail(c, 'STORAGE_NOT_CONFIGURED', error.message, 503)
      }
      logger.error({ errorName: errorName(error), docId }, 'Private verification document deletion failed')
      return fail(c, 'STORAGE_ERROR', 'Could not remove the private document.', 502)
    }

    const [deleted] = await db
      .delete(verificationDocuments)
      .where(
        and(
          eq(verificationDocuments.id, docId),
          eq(verificationDocuments.caseId, documentRow.document.caseId),
        ),
      )
      .returning()

    if (!deleted) return fail(c, 'NOT_FOUND', 'Document not found.', 404)

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: 'document.removed',
      entityType: 'verification_document',
      entityId: docId,
      before: { fileName: deleted.fileName, docType: deleted.docType },
    })

    return ok(c, { deletedId: docId })
  })
}
