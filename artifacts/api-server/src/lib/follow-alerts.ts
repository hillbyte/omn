import { and, eq, isNotNull, isNull, ne } from 'drizzle-orm'
import { db, masjidFollows, masjids, users } from '@workspace/db'
import { logger } from './logger'
import { escapeEmailHtml, publicAppUrl, sendTransactionalEmail } from './email'

export interface PublicMasjidPost {
  id: string
  masjidId: string
  type: string
  title: string
}

export function followAlertCategory(type: string): 'events' | 'needs' {
  return type === 'community' ? 'events' : 'needs'
}

export async function notifyMasjidFollowers(post: PublicMasjidPost): Promise<void> {
  const category = followAlertCategory(post.type)
  const preference = category === 'events' ? masjidFollows.alertEvents : masjidFollows.alertNeeds
  const subscribers = await db
    .select({
      email: users.email,
      masjidName: masjids.name,
    })
    .from(masjidFollows)
    .innerJoin(users, eq(masjidFollows.userId, users.id))
    .innerJoin(masjids, eq(masjidFollows.masjidId, masjids.id))
    .where(
      and(
        eq(masjidFollows.masjidId, post.masjidId),
        eq(preference, true),
        isNotNull(users.emailVerifiedAt),
        isNull(users.suspendedAt),
        ne(masjids.status, 'suspended'),
      ),
    )

  if (!subscribers.length) return

  const categoryLabel = category === 'events' ? 'public event' : 'community need'
  const eventUrl = publicAppUrl(`/events/${encodeURIComponent(post.id)}`)
  const preferencesUrl = publicAppUrl('/following')

  let failed = 0
  for (let offset = 0; offset < subscribers.length; offset += 8) {
    const batch = subscribers.slice(offset, offset + 8)
    const results = await Promise.allSettled(
      batch.map((subscriber) =>
        sendTransactionalEmail({
          to: subscriber.email,
          subject: `New ${categoryLabel} from Open Masjid Network`,
          text: [
            `${subscriber.masjidName} posted a new ${categoryLabel}: ${post.title}`,
            `View the public post: ${eventUrl}`,
            `Manage or stop these alerts: ${preferencesUrl}`,
            'You received this email because you chose alerts for this masjid.',
          ]
            .filter(Boolean)
            .join('\n\n'),
          html: `<!doctype html><html><body style="margin:0;background:#f4f6ef;padding:28px;font-family:Arial,sans-serif;color:#123c32"><main style="max-width:560px;margin:auto;background:#fff;border:1px solid #dce5d9;border-radius:18px;padding:28px"><p style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#547468">Open Masjid Network</p><h1 style="font-size:24px">New ${categoryLabel}</h1><p><strong>${escapeEmailHtml(subscriber.masjidName)}</strong> posted:</p><h2 style="font-size:19px">${escapeEmailHtml(post.title)}</h2><p style="margin:24px 0"><a href="${escapeEmailHtml(eventUrl)}" style="display:inline-block;background:#083329;color:#fff;text-decoration:none;padding:12px 18px;border-radius:9px;font-weight:700">View public post</a></p><p style="font-size:13px;color:#597066">You received this because you chose email alerts for this masjid. <a href="${escapeEmailHtml(preferencesUrl)}" style="color:#0b4a3b">Manage or stop alerts</a>.</p></main></body></html>`,
        }),
      ),
    )
    failed += results.filter((result) => result.status === 'rejected').length
  }

  if (failed > 0) {
    logger.warn(
      { masjidId: post.masjidId, postId: post.id, category, failed, attempted: subscribers.length },
      'Some opted-in masjid follower alerts could not be delivered',
    )
  }
}
