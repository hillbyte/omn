import { and, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import {
  db,
  masjidFollows,
  masjids,
} from '@workspace/db'
import {
  FollowMasjidBody,
  FollowMasjidResponse,
  ListMyMasjidFollowsResponse,
  UnfollowMasjidParams,
  UnfollowMasjidResponse,
  UpdateMasjidFollowBody,
  UpdateMasjidFollowParams,
  UpdateMasjidFollowResponse,
} from '@workspace/api-zod'
import { ok, fail } from '../../lib/response'
import { getSession } from '../../lib/auth'

function followImageUrl(row: {
  masjidId: string
  status: string
  profileImageKey: string | null
  profileImageUpdatedAt: Date | null
}): string | null {
  if (!row.profileImageKey || row.status === 'suspended') return null
  return `/api/v1/masjids/${row.masjidId}/image?v=${row.profileImageUpdatedAt?.getTime() ?? 0}`
}

function toPublicFollow(row: {
  masjidId: string
  name: string
  slug: string
  city: string
  country: string
  status: string
  profileImageKey: string | null
  profileImageUpdatedAt: Date | null
  alertEvents: boolean
  alertNeeds: boolean
  followedAt: Date
  updatedAt: Date
}) {
  return {
    masjidId: row.masjidId,
    name: row.name,
    slug: row.slug,
    city: row.city,
    country: row.country,
    status: row.status,
    verified: row.status === 'verified',
    imageUrl: followImageUrl(row),
    alertEvents: row.alertEvents,
    alertNeeds: row.alertNeeds,
    followedAt: row.followedAt,
    updatedAt: row.updatedAt,
  }
}

async function getFollow(userId: string, masjidId: string) {
  const [row] = await db
    .select({
      masjidId: masjids.id,
      name: masjids.name,
      slug: masjids.slug,
      city: masjids.city,
      country: masjids.country,
      status: masjids.status,
      profileImageKey: masjids.profileImageKey,
      profileImageUpdatedAt: masjids.profileImageUpdatedAt,
      alertEvents: masjidFollows.alertEvents,
      alertNeeds: masjidFollows.alertNeeds,
      followedAt: masjidFollows.createdAt,
      updatedAt: masjidFollows.updatedAt,
    })
    .from(masjidFollows)
    .innerJoin(masjids, eq(masjidFollows.masjidId, masjids.id))
    .where(and(eq(masjidFollows.userId, userId), eq(masjidFollows.masjidId, masjidId)))
    .limit(1)

  return row ? toPublicFollow(row) : null
}

export function registerFollowRoutes(app: Hono) {
  app.get('/v1/me/follows', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in to view followed masjids.', 401)

    const rows = await db
      .select({
        masjidId: masjids.id,
        name: masjids.name,
        slug: masjids.slug,
        city: masjids.city,
        country: masjids.country,
        status: masjids.status,
        profileImageKey: masjids.profileImageKey,
        profileImageUpdatedAt: masjids.profileImageUpdatedAt,
        alertEvents: masjidFollows.alertEvents,
        alertNeeds: masjidFollows.alertNeeds,
        followedAt: masjidFollows.createdAt,
        updatedAt: masjidFollows.updatedAt,
      })
      .from(masjidFollows)
      .innerJoin(masjids, eq(masjidFollows.masjidId, masjids.id))
      .where(eq(masjidFollows.userId, session.userId))
      .orderBy(desc(masjidFollows.createdAt))

    const follows = rows.map(toPublicFollow)
    ListMyMasjidFollowsResponse.parse({ ok: true, data: { follows } })
    return ok(c, { follows })
  })

  app.post('/v1/me/follows', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in to follow a masjid.', 401)

    const body = await c.req.json().catch(() => null)
    const parsed = FollowMasjidBody.safeParse(body)
    if (!parsed.success) {
      return fail(c, 'VALIDATION_ERROR', 'Choose a valid masjid to follow.', 400, parsed.error.flatten())
    }

    const [masjid] = await db
      .select({ id: masjids.id, status: masjids.status })
      .from(masjids)
      .where(eq(masjids.id, parsed.data.masjidId))
      .limit(1)
    if (!masjid) return fail(c, 'NOT_FOUND', 'Masjid not found.', 404)
    if (masjid.status === 'suspended') {
      return fail(c, 'MASJID_UNAVAILABLE', 'This masjid is not available to follow.', 409)
    }

    await db
      .insert(masjidFollows)
      .values({ userId: session.userId, masjidId: masjid.id })
      .onConflictDoNothing({ target: [masjidFollows.userId, masjidFollows.masjidId] })

    const follow = await getFollow(session.userId, masjid.id)
    if (!follow) return fail(c, 'NOT_FOUND', 'Masjid could not be followed.', 404)

    FollowMasjidResponse.parse({ ok: true, data: { follow } })
    return ok(c, { follow }, 201)
  })

  app.patch('/v1/me/follows/:masjidId', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in to change alert preferences.', 401)

    const parsedParams = UpdateMasjidFollowParams.safeParse(c.req.param())
    if (!parsedParams.success) return fail(c, 'VALIDATION_ERROR', 'Invalid masjid ID.', 400)

    const body = await c.req.json().catch(() => null)
    const parsedBody = UpdateMasjidFollowBody.safeParse(body)
    if (!parsedBody.success) {
      return fail(c, 'VALIDATION_ERROR', 'Choose whether to receive event and need alerts.', 400)
    }

    const [updated] = await db
      .update(masjidFollows)
      .set({
        alertEvents: parsedBody.data.alertEvents,
        alertNeeds: parsedBody.data.alertNeeds,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(masjidFollows.userId, session.userId),
          eq(masjidFollows.masjidId, parsedParams.data.masjidId),
        ),
      )
      .returning({ masjidId: masjidFollows.masjidId })
    if (!updated) return fail(c, 'NOT_FOUND', 'Follow not found.', 404)

    const follow = await getFollow(session.userId, updated.masjidId)
    if (!follow) return fail(c, 'NOT_FOUND', 'Follow not found.', 404)

    UpdateMasjidFollowResponse.parse({ ok: true, data: { follow } })
    return ok(c, { follow })
  })

  app.delete('/v1/me/follows/:masjidId', async (c) => {
    const session = await getSession(c, 'web')
    if (!session) return fail(c, 'UNAUTHORIZED', 'Sign in to unfollow a masjid.', 401)

    const parsedParams = UnfollowMasjidParams.safeParse(c.req.param())
    if (!parsedParams.success) return fail(c, 'VALIDATION_ERROR', 'Invalid masjid ID.', 400)

    const [removed] = await db
      .delete(masjidFollows)
      .where(
        and(
          eq(masjidFollows.userId, session.userId),
          eq(masjidFollows.masjidId, parsedParams.data.masjidId),
        ),
      )
      .returning({ masjidId: masjidFollows.masjidId })
    if (!removed) return fail(c, 'NOT_FOUND', 'Follow not found.', 404)

    const result = { masjidId: removed.masjidId, unfollowed: true }
    UnfollowMasjidResponse.parse({ ok: true, data: result })
    return ok(c, result)
  })
}
