import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { asc, desc, eq } from 'drizzle-orm'
import { db, launchgoodFeaturedCampaigns } from '@workspace/db'
import { ok, fail } from '../../lib/response'
import { getSession, type AuthSession } from '../../lib/auth'
import { writeAuditLog } from '../../lib/audit'
import { logger } from '../../lib/logger'
import {
  isSafeHttpImageUrl,
  isSafeLaunchGoodUrl,
  LAUNCHGOOD_CATEGORIES,
  LAUNCHGOOD_SORTS,
  launchGoodClient,
  LaunchGoodConfigurationError,
  LaunchGoodRateLimitError,
  LaunchGoodUpstreamError,
  type LaunchGoodClient,
} from '../../lib/launchgood'

const featureCampaignSchema = z.object({
  externalId: z.string().regex(/^[1-9][0-9]{0,9}$/, 'Invalid LaunchGood campaign ID'),
  slug: z.string().min(1).max(160),
  url: z.string().url().refine(isSafeLaunchGoodUrl, 'URL must be an https://launchgood.com link'),
  name: z.string().min(2).max(240),
  tagline: z.string().max(1000).nullable().optional(),
  status: z.string().min(1).max(40).default('active'),
  categories: z.array(z.string().max(64)).max(12).default([]),
  goal: z
    .object({
      amountMinor: z.number().int().min(0),
      currency: z.string().length(3),
    })
    .nullable()
    .optional(),
  raised: z.object({
    amountMinor: z.number().int().min(0),
    currency: z.string().length(3),
  }),
  donationCount: z.number().int().min(0).default(0),
  fundedPercentage: z.number().int().min(0).default(0),
  daysLeft: z.number().int().min(0).nullable().optional(),
  zakatEligible: z.boolean().default(false),
  zakatVerified: z.boolean().default(false),
  country: z.string().max(8).nullable().optional(),
  location: z.string().max(200).nullable().optional(),
  imageUrl: z.string().url().nullable().optional(),
  creatorName: z.string().max(160).nullable().optional(),
  organization: z
    .object({
      id: z.string().max(120),
      name: z.string().max(200),
    })
    .nullable()
    .optional(),
})

async function requireAdmin(c: Context): Promise<AuthSession | null> {
  const session = await getSession(c, 'admin')
  if (!session || session.role !== 'admin' || !session.mfaVerified) {
    return null
  }
  return session
}

function toPublicFeaturedCampaign(row: typeof launchgoodFeaturedCampaigns.$inferSelect) {
  return {
    id: row.id,
    externalId: row.externalId,
    slug: row.slug,
    url: row.url,
    name: row.name,
    tagline: row.tagline,
    status: row.status,
    categories: row.categories ?? [],
    goal:
      row.goalAmountMinor !== null && row.goalCurrency
        ? { amountMinor: row.goalAmountMinor, currency: row.goalCurrency }
        : null,
    raised: {
      amountMinor: row.raisedAmountMinor,
      currency: row.raisedCurrency,
    },
    donationCount: row.donationCount,
    fundedPercentage: row.fundedPercentage,
    daysLeft: row.daysLeft,
    zakatEligible: row.zakatEligible,
    zakatVerified: row.zakatVerified,
    country: row.country,
    location: row.location,
    imageUrl: row.imageUrl,
    creatorName: row.creatorName,
    organization:
      row.organizationId && row.organizationName
        ? { id: row.organizationId, name: row.organizationName }
        : null,
    source: 'launchgood' as const,
    sourceLabel: 'LaunchGood' as const,
    donationFlow: 'external' as const,
    lastSyncedAt: row.lastSyncedAt,
  }
}

function handleLaunchGoodError(c: Context, error: unknown): Response {
  if (error instanceof LaunchGoodConfigurationError) {
    return fail(c, 'LAUNCHGOOD_NOT_CONFIGURED', error.message, 503)
  }
  if (error instanceof LaunchGoodRateLimitError) {
    return fail(c, 'LAUNCHGOOD_RATE_LIMITED', error.message, 429, {
      retryAfterSeconds: error.retryAfterSeconds,
    })
  }
  if (error instanceof LaunchGoodUpstreamError) {
    const status =
      error.upstreamStatus === 400
        ? 400
        : error.upstreamStatus === 404
          ? 404
          : error.upstreamStatus === 503
            ? 503
            : 502
    return fail(c, 'LAUNCHGOOD_UPSTREAM_ERROR', error.message, status)
  }
  logger.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'LaunchGood route failed')
  return fail(c, 'LAUNCHGOOD_UPSTREAM_ERROR', 'LaunchGood request failed.', 502)
}

export function registerLaunchGoodRoutes(app: Hono, client: LaunchGoodClient = launchGoodClient) {
  // Public discovery endpoint: serves admin-curated LaunchGood campaigns alongside OMN needs/events.
  // Never calls LaunchGood directly per pageview and never exposes credentials or tokens.
  app.get('/v1/launchgood/campaigns', async (c) => {
    const q = c.req.query('q')?.trim().toLowerCase()
    const category = c.req.query('category')?.trim()
    const rows = await db
      .select()
      .from(launchgoodFeaturedCampaigns)
      .where(eq(launchgoodFeaturedCampaigns.active, true))
      .orderBy(asc(launchgoodFeaturedCampaigns.sortOrder), desc(launchgoodFeaturedCampaigns.updatedAt))
      .limit(40)

    const filtered = rows.filter((row) => {
      if (category && category !== 'all' && !(row.categories ?? []).includes(category)) {
        return false
      }
      if (q) {
        const hay = `${row.name} ${row.tagline ?? ''} ${row.organizationName ?? ''} ${row.location ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return ok(c, filtered.map(toPublicFeaturedCampaign))
  })

  // Admin-only: connection & rate-limit status
  app.get('/v1/admin/launchgood/status', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)

    const featuredRows = await db
      .select({
        id: launchgoodFeaturedCampaigns.id,
        active: launchgoodFeaturedCampaigns.active,
        lastSyncedAt: launchgoodFeaturedCampaigns.lastSyncedAt,
      })
      .from(launchgoodFeaturedCampaigns)

    const latestSync = featuredRows.reduce<Date | null>((acc, r) => {
      if (!acc || r.lastSyncedAt > acc) return r.lastSyncedAt
      return acc
    }, null)

    return ok(c, {
      ...client.getConnectionStatus(),
      featuredCount: featuredRows.filter((r) => r.active).length,
      lastFeaturedSyncAt: latestSync ? latestSync.toISOString() : null,
    })
  })

  // Admin-only: search live public LaunchGood campaigns with pagination & read-only scope
  app.get('/v1/admin/launchgood/search', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)

    const q = c.req.query('q')?.trim() || undefined
    const sortRaw = c.req.query('sort')?.trim()
    const sort = (LAUNCHGOOD_SORTS as readonly string[]).includes(sortRaw ?? '')
      ? (sortRaw as (typeof LAUNCHGOOD_SORTS)[number])
      : undefined
    const categoryRaw = c.req.query('category')?.trim()
    const categories =
      categoryRaw && (LAUNCHGOOD_CATEGORIES as readonly string[]).includes(categoryRaw)
        ? [categoryRaw]
        : undefined
    const countryRaw = c.req.query('country')?.trim().toUpperCase()
    const countries = countryRaw && /^[A-Z]{2}$/.test(countryRaw) ? [countryRaw] : undefined
    const zakatVerified = c.req.query('zakatVerified') === 'true' ? true : undefined
    const limit = c.req.query('limit') ? Number(c.req.query('limit')) : 12
    const offset = c.req.query('offset') ? Number(c.req.query('offset')) : 0

    if (!Number.isFinite(limit) || !Number.isFinite(offset) || limit < 1 || offset < 0) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid pagination parameters.', 400)
    }

    try {
      const [result, existing] = await Promise.all([
        client.listCampaigns({ q, sort, categories, countries, zakatVerified, limit, offset }),
        db
          .select({ externalId: launchgoodFeaturedCampaigns.externalId })
          .from(launchgoodFeaturedCampaigns)
          .where(eq(launchgoodFeaturedCampaigns.active, true)),
      ])
      const featuredIds = new Set(existing.map((e) => e.externalId))
      return ok(c, {
        campaigns: result.campaigns.map((camp) => ({
          ...camp,
          isFeatured: featuredIds.has(camp.id),
        })),
        meta: result.meta,
        rateLimit: result.rateLimit,
      })
    } catch (error) {
      return handleLaunchGoodError(c, error)
    }
  })

  // Admin-only: list featured LaunchGood campaigns
  app.get('/v1/admin/launchgood/featured', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)

    const rows = await db
      .select()
      .from(launchgoodFeaturedCampaigns)
      .orderBy(asc(launchgoodFeaturedCampaigns.sortOrder), desc(launchgoodFeaturedCampaigns.updatedAt))

    return ok(c, rows.map(toPublicFeaturedCampaign))
  })

  // Admin-only: feature (select) a public LaunchGood campaign for OMN discovery
  app.post('/v1/admin/launchgood/featured', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)

    const body = await c.req.json().catch(() => null)
    const parsed = featureCampaignSchema.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Invalid LaunchGood campaign details.', 400, parsed.error.flatten())
    }

    const d = parsed.data
    const safeImageUrl = isSafeHttpImageUrl(d.imageUrl)
    const now = new Date()

    const [existing] = await db
      .select()
      .from(launchgoodFeaturedCampaigns)
      .where(eq(launchgoodFeaturedCampaigns.externalId, d.externalId))
      .limit(1)

    const values = {
      externalId: d.externalId,
      slug: d.slug,
      url: d.url,
      name: d.name.trim(),
      tagline: d.tagline?.trim() || null,
      status: d.status,
      categories: d.categories,
      goalAmountMinor: d.goal ? d.goal.amountMinor : null,
      goalCurrency: d.goal ? d.goal.currency.toUpperCase() : null,
      raisedAmountMinor: d.raised.amountMinor,
      raisedCurrency: d.raised.currency.toUpperCase(),
      donationCount: d.donationCount,
      fundedPercentage: d.fundedPercentage,
      daysLeft: d.daysLeft ?? null,
      zakatEligible: d.zakatEligible,
      zakatVerified: d.zakatVerified,
      country: d.country?.toUpperCase() ?? null,
      location: d.location?.trim() || null,
      imageUrl: safeImageUrl,
      creatorName: d.creatorName?.trim() || null,
      organizationId: d.organization?.id ?? null,
      organizationName: d.organization?.name ?? null,
      active: true,
      featuredBy: admin.userId,
      lastSyncedAt: now,
      updatedAt: now,
    }

    const [saved] = existing
      ? await db
          .update(launchgoodFeaturedCampaigns)
          .set(values)
          .where(eq(launchgoodFeaturedCampaigns.id, existing.id))
          .returning()
      : await db.insert(launchgoodFeaturedCampaigns).values(values).returning()

    await writeAuditLog({
      actorId: admin.userId,
      actorEmail: admin.email,
      action: 'launchgood.campaign_featured',
      entityType: 'launchgood_campaign',
      entityId: saved!.id,
      before: existing ? { externalId: existing.externalId, active: existing.active } : null,
      after: { externalId: saved!.externalId, name: saved!.name, url: saved!.url },
    })

    return ok(c, { campaign: toPublicFeaturedCampaign(saved!) }, existing ? 200 : 201)
  })

  // Admin-only: sync live progress for a featured LaunchGood campaign
  app.post('/v1/admin/launchgood/featured/:id/sync', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)

    const idParsed = z.string().uuid().safeParse(c.req.param('id'))
    if (!idParsed.success) return fail(c, 'VALIDATION_ERROR', 'Invalid featured campaign ID.', 400)

    const [existing] = await db
      .select()
      .from(launchgoodFeaturedCampaigns)
      .where(eq(launchgoodFeaturedCampaigns.id, idParsed.data))
      .limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Featured LaunchGood campaign not found.', 404)

    try {
      const { campaign, rateLimit } = await client.getCampaign(existing.externalId)
      const now = new Date()
      const [updated] = await db
        .update(launchgoodFeaturedCampaigns)
        .set({
          slug: campaign.slug,
          url: campaign.url,
          name: campaign.name,
          tagline: campaign.tagline,
          status: campaign.status,
          categories: campaign.categories,
          goalAmountMinor: campaign.goal?.amountMinor ?? null,
          goalCurrency: campaign.goal?.currency ?? null,
          raisedAmountMinor: campaign.raised.amountMinor,
          raisedCurrency: campaign.raised.currency,
          donationCount: campaign.donationCount,
          fundedPercentage: campaign.fundedPercentage,
          daysLeft: campaign.daysLeft,
          zakatEligible: campaign.zakatEligible,
          zakatVerified: campaign.zakatVerified,
          country: campaign.country,
          location: campaign.location,
          imageUrl: campaign.imageUrl,
          creatorName: campaign.creatorName,
          organizationId: campaign.organization?.id ?? null,
          organizationName: campaign.organization?.name ?? null,
          lastSyncedAt: now,
          updatedAt: now,
        })
        .where(eq(launchgoodFeaturedCampaigns.id, existing.id))
        .returning()

      await writeAuditLog({
        actorId: admin.userId,
        actorEmail: admin.email,
        action: 'launchgood.campaign_synced',
        entityType: 'launchgood_campaign',
        entityId: existing.id,
        before: {
          raisedAmountMinor: existing.raisedAmountMinor,
          donationCount: existing.donationCount,
          status: existing.status,
        },
        after: {
          raisedAmountMinor: updated!.raisedAmountMinor,
          donationCount: updated!.donationCount,
          status: updated!.status,
        },
      })

      return ok(c, { campaign: toPublicFeaturedCampaign(updated!), rateLimit })
    } catch (error) {
      return handleLaunchGoodError(c, error)
    }
  })

  // Admin-only: remove a featured LaunchGood campaign from OMN discovery
  app.delete('/v1/admin/launchgood/featured/:id', async (c) => {
    const admin = await requireAdmin(c)
    if (!admin) return fail(c, 'UNAUTHORIZED', 'Admin MFA session required.', 401)

    const idParsed = z.string().uuid().safeParse(c.req.param('id'))
    if (!idParsed.success) return fail(c, 'VALIDATION_ERROR', 'Invalid featured campaign ID.', 400)

    const [existing] = await db
      .select()
      .from(launchgoodFeaturedCampaigns)
      .where(eq(launchgoodFeaturedCampaigns.id, idParsed.data))
      .limit(1)
    if (!existing) return fail(c, 'NOT_FOUND', 'Featured LaunchGood campaign not found.', 404)

    await db.delete(launchgoodFeaturedCampaigns).where(eq(launchgoodFeaturedCampaigns.id, existing.id))

    await writeAuditLog({
      actorId: admin.userId,
      actorEmail: admin.email,
      action: 'launchgood.campaign_removed',
      entityType: 'launchgood_campaign',
      entityId: existing.id,
      before: { externalId: existing.externalId, name: existing.name },
      after: null,
    })

    return ok(c, { removed: true, id: existing.id })
  })
}
