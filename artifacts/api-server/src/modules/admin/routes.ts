import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { and, desc, eq, inArray, ne } from 'drizzle-orm'
import {
  db,
  masjids,
  events,
  verificationCases,
  verificationDocuments,
  paymentMethods,
  reports,
  auditLogs,
  users,
} from '@workspace/db'
import { ok, fail } from '../../lib/response'
import { getSession, type AuthSession } from '../../lib/auth'
import { writeAuditLog } from '../../lib/audit'
import { logger } from '../../lib/logger'
import {
  deletePrivateObject,
  ObjectStorageConfigurationError,
} from '../../lib/object-storage'

const caseDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'needs_info', 'in_review']),
  callNotes: z.string().max(2000).optional(),
  rejectionReason: z.string().max(1000).optional(),
})

const paymentDecisionSchema = z.object({
  decision: z.enum(['verified', 'rejected']),
})

const reportCreateSchema = z.object({
  targetType: z.enum(['masjid', 'event']),
  targetId: z.string().uuid(),
  reporterName: z.string().min(2).max(120),
  reason: z.string().min(3).max(120),
  details: z.string().max(1500).optional(),
})

const reportResolveSchema = z.object({
  status: z.enum(['resolved', 'dismissed']),
})

const suspendSchema = z.object({
  suspend: z.boolean(),
  reason: z.string().max(500).optional(),
})

async function requireAdmin(c: Context): Promise<AuthSession | null> {
  const session = await getSession(c, 'admin')
  if (!session || session.role !== 'admin' || !session.mfaVerified) {
    return null
  }
  return session
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError'
}

export function registerAdminAndReportRoutes(app: Hono) {
  // Public report submission
  app.post('/v1/reports', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = reportCreateSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Please provide a reason and your name.', 400)
    }

    if (parsed.data.targetType === 'masjid') {
      const [target] = await db
        .select({ id: masjids.id })
        .from(masjids)
        .where(
          and(
            eq(masjids.id, parsed.data.targetId),
            ne(masjids.status, 'suspended'),
          ),
        )
        .limit(1)
      if (!target) return fail(c, 'NOT_FOUND', 'This masjid is not available for reporting.', 404)
    } else {
      const [target] = await db
        .select({ id: events.id })
        .from(events)
        .innerJoin(masjids, eq(events.masjidId, masjids.id))
        .where(
          and(
            eq(events.id, parsed.data.targetId),
            eq(events.status, 'active'),
            ne(masjids.status, 'suspended'),
          ),
        )
        .limit(1)
      if (!target) return fail(c, 'NOT_FOUND', 'This event is not available for reporting.', 404)
    }

    const [created] = await db
      .insert(reports)
      .values({
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        reporterName: parsed.data.reporterName.trim(),
        reason: parsed.data.reason.trim(),
        details: parsed.data.details?.trim() ?? null,
        status: 'open',
      })
      .returning()

    return ok(c, { report: created }, 201)
  })

  // Admin overview (verification queue, payment reviews, reports, masjids, users, audit log)
  app.get('/v1/admin/overview', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) {
      return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)
    }

    const [allCases, allDocs, allPayments, allReports, allMasjids, allUsers, logs] =
      await Promise.all([
        db.select().from(verificationCases).orderBy(desc(verificationCases.createdAt)),
        db.select().from(verificationDocuments),
        db.select().from(paymentMethods).orderBy(desc(paymentMethods.createdAt)),
        db.select().from(reports).orderBy(desc(reports.createdAt)),
        db.select().from(masjids).orderBy(desc(masjids.createdAt)),
        db
          .select({
            id: users.id,
            email: users.email,
            name: users.name,
            role: users.role,
            suspendedAt: users.suspendedAt,
            createdAt: users.createdAt,
          })
          .from(users)
          .orderBy(desc(users.createdAt)),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100),
      ])

    const masjidById = new Map(allMasjids.map((m) => [m.id, m]))
    const eventReportIds = [
      ...new Set(
        allReports
          .filter((report) => report.targetType === 'event')
          .map((report) => report.targetId),
      ),
    ]
    const reportedEvents =
      eventReportIds.length > 0
        ? await db
            .select({
              id: events.id,
              title: events.title,
              masjidId: events.masjidId,
            })
            .from(events)
            .where(inArray(events.id, eventReportIds))
        : []
    const eventById = new Map(reportedEvents.map((event) => [event.id, event]))
    const docsByCase = new Map<string, typeof allDocs>()
    for (const doc of allDocs) {
      const list = docsByCase.get(doc.caseId) ?? []
      list.push(doc)
      docsByCase.set(doc.caseId, list)
    }

    const cases = allCases.map((vc) => {
      const m = masjidById.get(vc.masjidId)
      return {
        ...vc,
        masjid: m
          ? {
              id: m.id,
              name: m.name,
              slug: m.slug,
              city: m.city,
              address: m.address,
              phone: m.phone,
              whatsapp: m.whatsapp,
              email: m.email,
              status: m.status,
              lat: m.lat,
              lng: m.lng,
            }
          : null,
        documents: (docsByCase.get(vc.id) ?? []).map(
          ({ storageKey: _storageKey, ...document }) => document,
        ),
      }
    })

    const paymentReviews = allPayments.map((pm) => {
      const m = masjidById.get(pm.masjidId)
      return {
        ...pm,
        masjidName: m?.name ?? 'Unknown masjid',
        masjidCity: m?.city ?? '',
      }
    })

    return ok(c, {
      cases,
      paymentReviews,
      reports: allReports.map((report) => {
        if (report.targetType === 'masjid') {
          const masjid = masjidById.get(report.targetId)
          return {
            ...report,
            targetName: masjid?.name ?? 'Masjid no longer available',
            targetPath: masjid ? `/masjid/${masjid.slug}` : null,
            targetContext: masjid ? `${masjid.city}, ${masjid.country}` : '',
          }
        }

        const event = eventById.get(report.targetId)
        const masjid = event ? masjidById.get(event.masjidId) : undefined
        return {
          ...report,
          targetName: event?.title ?? 'Event no longer available',
          targetPath: event ? `/events/${event.id}` : null,
          targetContext: masjid ? `${masjid.name} · ${masjid.city}, ${masjid.country}` : '',
        }
      }),
      masjids: allMasjids,
      users: allUsers,
      auditLogs: logs,
    })
  })

  // Approve / reject / request_info on a verification case
  app.post('/v1/admin/cases/:id/decision', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)

    const id = c.req.param('id')
    const body = await c.req.json().catch(() => null)
    const parsed = caseDecisionSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid decision payload.', 400)
    }

    const [existing] = await db
      .select()
      .from(verificationCases)
      .where(eq(verificationCases.id, id))
      .limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Verification case not found.', 404)

    const rejectedDocuments =
      parsed.data.decision === 'rejected'
        ? await db
            .select()
            .from(verificationDocuments)
            .where(eq(verificationDocuments.caseId, id))
        : []
    if (parsed.data.decision === 'rejected') {
      try {
        for (const document of rejectedDocuments) {
          await deletePrivateObject(document.storageKey)
        }
      } catch (error) {
        if (error instanceof ObjectStorageConfigurationError) {
          return fail(c, 'STORAGE_NOT_CONFIGURED', error.message, 503)
        }
        logger.error(
          { errorName: errorName(error), caseId: id },
          'Rejected verification files could not be removed',
        )
        return fail(c, 'STORAGE_ERROR', 'Could not securely remove rejected verification files.', 502)
      }
    }

    const [updatedCase] = await db
      .update(verificationCases)
      .set({
        status: parsed.data.decision,
        callNotes: parsed.data.callNotes ?? existing.callNotes,
        rejectionReason: parsed.data.rejectionReason ?? existing.rejectionReason,
        reviewedBy: admin.userId,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(verificationCases.id, id))
      .returning()

    if (parsed.data.decision === 'approved') {
      await db
        .update(masjids)
        .set({ status: 'verified', updatedAt: new Date() })
        .where(eq(masjids.id, existing.masjidId))
    } else if (parsed.data.decision === 'rejected') {
      // Preserve the existing retention rule and remove both private files and their metadata.
      await db.delete(verificationDocuments).where(eq(verificationDocuments.caseId, id))
    }

    await writeAuditLog({
      actorId: admin.userId,
      actorEmail: admin.email,
      action: `verification.${parsed.data.decision}`,
      entityType: 'verification_case',
      entityId: id,
      before: { status: existing.status },
      after: { status: parsed.data.decision, callNotes: parsed.data.callNotes ?? null },
    })

    return ok(c, { case: updatedCase })
  })

  // Approve or reject a pending payment method
  app.post('/v1/admin/payment-methods/:id/decision', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)

    const id = c.req.param('id')
    const body = await c.req.json().catch(() => null)
    const parsed = paymentDecisionSchema.safeParse(body)
    if (!parsed.success) return fail(c, 'VALIDATION_ERROR', 'Invalid decision.', 400)

    const [existing] = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.id, id))
      .limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Payment method not found.', 404)

    const [updated] = await db
      .update(paymentMethods)
      .set({
        status: parsed.data.decision,
        verifiedAt: parsed.data.decision === 'verified' ? new Date() : null,
        verifiedBy: admin.userId,
      })
      .where(eq(paymentMethods.id, id))
      .returning()

    await writeAuditLog({
      actorId: admin.userId,
      actorEmail: admin.email,
      action: `payment_method.${parsed.data.decision}`,
      entityType: 'payment_method',
      entityId: id,
      before: { status: existing.status },
      after: { status: parsed.data.decision },
    })

    return ok(c, { paymentMethod: updated })
  })

  // Suspend or restore a masjid
  app.post('/v1/admin/masjids/:id/suspend', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)

    const id = c.req.param('id')
    const body = await c.req.json().catch(() => null)
    const parsed = suspendSchema.safeParse(body)
    if (!parsed.success) return fail(c, 'VALIDATION_ERROR', 'Invalid suspend payload.', 400)

    const [existing] = await db.select().from(masjids).where(eq(masjids.id, id)).limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Masjid not found.', 404)

    const nextStatus = parsed.data.suspend ? 'suspended' : 'verified'
    const [updated] = await db
      .update(masjids)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(masjids.id, id))
      .returning()

    await writeAuditLog({
      actorId: admin.userId,
      actorEmail: admin.email,
      action: parsed.data.suspend ? 'masjid.suspended' : 'masjid.restored',
      entityType: 'masjid',
      entityId: id,
      before: { status: existing.status },
      after: { status: nextStatus, reason: parsed.data.reason ?? null },
    })

    return ok(c, { masjid: updated })
  })

  // Resolve or dismiss a report
  app.post('/v1/admin/reports/:id/resolve', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)

    const id = c.req.param('id')
    const body = await c.req.json().catch(() => null)
    const parsed = reportResolveSchema.safeParse(body)
    if (!parsed.success) return fail(c, 'VALIDATION_ERROR', 'Invalid report status.', 400)

    const [existing] = await db.select().from(reports).where(eq(reports.id, id)).limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Report not found.', 404)

    const [updated] = await db
      .update(reports)
      .set({
        status: parsed.data.status,
        resolvedBy: admin.userId,
        resolvedAt: new Date(),
      })
      .where(eq(reports.id, id))
      .returning()

    await writeAuditLog({
      actorId: admin.userId,
      actorEmail: admin.email,
      action: `report.${parsed.data.status}`,
      entityType: 'report',
      entityId: id,
      before: { status: existing.status },
      after: { status: parsed.data.status },
    })

    return ok(c, { report: updated })
  })
}
