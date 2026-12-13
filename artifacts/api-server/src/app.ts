import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { config } from './config'
import { logger } from './lib/logger'
import { ok, fail } from './lib/response'
import { openApiSpec, scalarDocsHtml } from './lib/openapi'
import { registerAuthRoutes } from './modules/auth/routes'
import { registerMasjidRoutes } from './modules/masjids/routes'
import { registerEventRoutes } from './modules/events/routes'
import { registerClaimRoutes } from './modules/claims/routes'
import { registerAdminAndReportRoutes } from './modules/admin/routes'
import { registerLaunchGoodRoutes } from './modules/launchgood/routes'
import { registerFollowRoutes } from './modules/follows/routes'
import { expireStaleClaims } from './lib/claim-expiration'

const root = new Hono()
const allowedOrigins = new Set(
  (config.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
)

root.use(
  '*',
  cors({
    origin: (origin) => (allowedOrigins.has(origin) ? origin : ''),
    credentials: true,
    allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }),
)

root.onError((err, c) => {
  logger.error({ err, path: c.req.path }, 'Unhandled API error')
  return fail(c, 'INTERNAL_ERROR', 'An unexpected error occurred.', 500)
})

const api = new Hono()

api.get('/healthz', (c) => ok(c, { status: 'ok', service: 'omn-api', engine: 'hono' }))
api.get('/openapi.json', (c) => c.json(openApiSpec))
api.get('/docs', (c) => c.html(scalarDocsHtml))
api.get('/internal/cron/expire-stale-claims', async (c) => {
  const secret = config.CRON_SECRET
  if (!secret) {
    return fail(c, 'CRON_NOT_CONFIGURED', 'Scheduled claim cleanup is not configured.', 503)
  }
  if (c.req.header('authorization') !== `Bearer ${secret}`) {
    return fail(c, 'UNAUTHORIZED', 'Valid scheduled task authorization is required.', 401)
  }

  try {
    const expiredCount = await expireStaleClaims()
    logger.info({ expiredCount }, 'Expired stale claims from scheduled task')
    return ok(c, { expiredCount })
  } catch (err) {
    logger.error({ err }, 'Scheduled stale-claim cleanup failed')
    return fail(c, 'CLEANUP_FAILED', 'Could not expire stale claims.', 503)
  }
})

registerAuthRoutes(api)
registerMasjidRoutes(api)
registerEventRoutes(api)
registerClaimRoutes(api)
registerAdminAndReportRoutes(api)
registerLaunchGoodRoutes(api)
registerFollowRoutes(api)

root.route('/api', api)

root.notFound((c) => fail(c, 'NOT_FOUND', 'Route not found.', 404))

export default root
