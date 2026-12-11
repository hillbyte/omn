import { Hono } from 'hono'
import { z } from 'zod'
import { and, desc, eq, ne } from 'drizzle-orm'
import {
  db,
  masjids,
  masjidMembers,
  paymentMethods,
  events,
  verificationCases,
  verificationDocuments,
  type PrayerTimesConfig,
} from '@workspace/db'
import { ok, paginated, fail, parsePagination } from '../../lib/response'
import { getSession } from '../../lib/auth'
import { haversineKm } from '../../lib/geo'
import { getProgramNightStrips } from '../../lib/fund-summary'
import { writeAuditLog } from '../../lib/audit'

const createMasjidSchema = z.object({
  name: z.string().min(3).max(200),
  city: z.string().min(2).max(120),
  country: z.string().min(2).max(80).default('India'),
  address: z.string().min(5).max(500),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  osmPlaceId: z.string().max(120).optional(),
  phone: z.string().max(40).optional(),
  whatsapp: z.string().max(40).optional(),
  email: z.string().email().optional(),
  description: z.string().max(1500).optional(),
  docType: z.string().max(64).default('trust_registration'),
  docFileName: z.string().max(255).default('trust-registration.pdf'),
  upiId: z.string().max(120).optional(),
})

const prayerTimesSchema = z.object({
  fajr: z.object({ adhan: z.string().min(4), jamaat: z.string().min(4) }),
  dhuhr: z.object({ adhan: z.string().min(4), jamaat: z.string().min(4) }),
  asr: z.object({ adhan: z.string().min(4), jamaat: z.string().min(4) }),
  maghrib: z.object({ adhan: z.string().min(4), jamaat: z.string().min(4) }),
  isha: z.object({ adhan: z.string().min(4), jamaat: z.string().min(4) }),
  jummah: z.object({ khutbah: z.string().min(4), jamaat: z.string().min(4) }),
  method: z.string().optional(),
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

function toSlug(name: string, city: string): string {
  const base = `${name}-${city}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 140)
  return `${base}-${Math.random().toString(36).slice(2, 6)}`
}

export function registerMasjidRoutes(app: Hono) {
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

    const rows = await db
      .select()
      .from(masjids)
      .where(ne(masjids.status, 'suspended'))

    const strips = await getProgramNightStrips(rows.map((r) => r.id))

    let enriched = rows.map((m) => {
      const strip = strips.get(m.id) ?? null
      const distanceKm =
        lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)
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

    // Rank by tonight's shortage descending, then verified first, then distance ascending
    enriched.sort((a, b) => {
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
    if (webSession) {
      const [member] = await db
        .select()
        .from(masjidMembers)
        .where(and(eq(masjidMembers.userId, webSession.userId), eq(masjidMembers.masjidId, masjid.id)))
        .limit(1)
      isMember = Boolean(member)
    }

    const strips = await getProgramNightStrips([masjid.id])
    const nightStrip = strips.get(masjid.id) ?? null

    const masjidEvents = await db
      .select()
      .from(events)
      .where(eq(events.masjidId, masjid.id))
      .orderBy(desc(events.createdAt))

    const allMethods = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.masjidId, masjid.id))
      .orderBy(desc(paymentMethods.createdAt))

    // Rule: Changing a payment method hides payments until an admin re-approves.
    const hasPendingPaymentChange = allMethods.some((pm) => pm.status === 'pending')
    const publicPaymentMethods = hasPendingPaymentChange
      ? []
      : allMethods.filter((pm) => pm.status === 'verified')

    const [latestCase] = isMember
      ? await db
          .select()
          .from(verificationCases)
          .where(eq(verificationCases.masjidId, masjid.id))
          .orderBy(desc(verificationCases.createdAt))
          .limit(1)
      : []

    // Rule: Masjid phone and WhatsApp are hidden until the masjid is verified.
    const canSeeContact = masjid.status === 'verified' || isMember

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
        phone: canSeeContact ? masjid.phone : null,
        whatsapp: canSeeContact ? masjid.whatsapp : null,
        email: canSeeContact ? masjid.email : null,
        description: masjid.description,
        prayerTimes: masjid.prayerTimes,
      },
      nightStrip,
      events: masjidEvents,
      paymentMethods: isMember ? allMethods : publicPaymentMethods,
      paymentsPausedForReview: hasPendingPaymentChange,
      isMember,
      verificationCase: isMember ? latestCase ?? null : null,
    })
  })

  // Create new masjid + verification case (requires signed-in manager)
  app.post('/v1/masjids', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) {
      return fail(c, 'UNAUTHORIZED', 'Sign in to register a masjid.', 401)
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

    const [created] = await db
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

    await db.insert(masjidMembers).values({
      userId: session.userId,
      masjidId: created.id,
      role: 'owner',
    })

    const [vCase] = await db
      .insert(verificationCases)
      .values({
        masjidId: created.id,
        status: 'submitted',
        submittedAt: new Date(),
      })
      .returning()

    await db.insert(verificationDocuments).values({
      caseId: vCase.id,
      docType: d.docType,
      fileName: d.docFileName,
      storageKey: `private/verification/${created.id}/${d.docFileName}`,
      mimeType: d.docFileName.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
      sizeBytes: 128000,
    })

    if (d.upiId) {
      await db.insert(paymentMethods).values({
        masjidId: created.id,
        type: 'upi',
        label: 'Primary UPI',
        details: { upiId: d.upiId.trim(), payeeName: d.name.trim() },
        status: 'pending',
      })
    }

    return ok(c, { masjid: created, verificationCase: vCase }, 201)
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
    if (!member || member.role === 'volunteer') {
      return fail(c, 'FORBIDDEN', 'Manager or owner role required.', 403)
    }

    const body = await c.req.json().catch(() => null)
    const parsed = prayerTimesSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid prayer times format.', 400)
    }

    const [updated] = await db
      .update(masjids)
      .set({ prayerTimes: parsed.data, updatedAt: new Date() })
      .where(eq(masjids.id, masjidId))
      .returning()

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
    if (!member || member.role !== 'owner') {
      return fail(c, 'FORBIDDEN', 'Only the masjid owner can change payment methods.', 403)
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
    if (!member) return fail(c, 'FORBIDDEN', 'Masjid membership required.', 403)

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

    return ok(c, { verificationCase: vCase, documents: docs })
  })

  // Upload or update a verification document (owner/manager)
  app.post('/v1/masjids/:id/documents', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in required.', 401)

    const masjidId = c.req.param('id')
    const [member] = await db
      .select()
      .from(masjidMembers)
      .where(and(eq(masjidMembers.userId, session.userId), eq(masjidMembers.masjidId, masjidId)))
      .limit(1)
    if (!member || member.role === 'volunteer') {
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
      fileName: z.string().min(2).max(255),
      mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png']).default('application/pdf'),
      sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024).default(102400),
      replaceDocId: z.string().uuid().optional(),
    })

    const body = await c.req.json().catch(() => null)
    const parsed = docSchema.safeParse(body)
    if (!parsed.success) {
      return fail(
        c,
        'VALIDATION_ERROR',
        'Allowed formats: PDF, JPG, or PNG under 10 MB.',
        400,
        parsed.error.flatten(),
      )
    }

    let [vCase] = await db
      .select()
      .from(verificationCases)
      .where(eq(verificationCases.masjidId, masjidId))
      .orderBy(desc(verificationCases.createdAt))
      .limit(1)

    if (!vCase) {
      ;[vCase] = await db
        .insert(verificationCases)
        .values({ masjidId, status: 'submitted', submittedAt: new Date() })
        .returning()
    } else if (vCase.status === 'needs_info' || vCase.status === 'draft') {
      ;[vCase] = await db
        .update(verificationCases)
        .set({ status: 'submitted', submittedAt: new Date(), updatedAt: new Date() })
        .where(eq(verificationCases.id, vCase.id))
        .returning()
    }

    if (parsed.data.replaceDocId) {
      await db
        .delete(verificationDocuments)
        .where(
          and(
            eq(verificationDocuments.id, parsed.data.replaceDocId),
            eq(verificationDocuments.caseId, vCase.id),
          ),
        )
    }

    const safeName = parsed.data.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
    const [doc] = await db
      .insert(verificationDocuments)
      .values({
        caseId: vCase.id,
        docType: parsed.data.docType,
        fileName: parsed.data.fileName,
        storageKey: `private/verification/${masjidId}/${Date.now()}-${safeName}`,
        mimeType: parsed.data.mimeType,
        sizeBytes: parsed.data.sizeBytes,
      })
      .returning()

    await writeAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: parsed.data.replaceDocId ? 'document.replaced' : 'document.uploaded',
      entityType: 'verification_document',
      entityId: doc.id,
      after: { docType: doc.docType, fileName: doc.fileName, sizeBytes: doc.sizeBytes },
    })

    return ok(c, { document: doc, verificationCase: vCase }, 201)
  })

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
    if (!member || member.role === 'volunteer') {
      return fail(c, 'FORBIDDEN', 'Manager or owner role required.', 403)
    }

    const [deleted] = await db
      .delete(verificationDocuments)
      .where(eq(verificationDocuments.id, docId))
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
