import { serve } from '@hono/node-server'
import { and, eq, lt } from 'drizzle-orm'
import { db, claims } from '@workspace/db'
import app from './app'
import { config } from './config'
import { logger } from './lib/logger'
import { seedIfEmpty } from './lib/seed'

async function expireStaleClaims() {
  try {
    await db
      .update(claims)
      .set({ status: 'expired' })
      .where(and(eq(claims.status, 'pledged'), lt(claims.expiresAt, new Date())))
  } catch (err) {
    logger.error({ err }, 'Error expiring stale claims')
  }
}

async function boot() {
  const demoSeedEnabled =
    config.ENABLE_DEMO_SEED === 'true' ||
    (config.NODE_ENV !== 'production' && config.ENABLE_DEMO_SEED !== 'false')
  if (demoSeedEnabled) await seedIfEmpty()
  await expireStaleClaims()
  setInterval(expireStaleClaims, 15 * 60 * 1000).unref()

  serve(
    {
      fetch: app.fetch,
      port: config.PORT,
      hostname: '0.0.0.0',
    },
    (info) => {
      logger.info({ port: info.port, engine: 'hono' }, 'Open Masjid Network API listening')
    },
  )
}

boot().catch((err) => {
  logger.error({ err }, 'Fatal boot error')
  process.exit(1)
})
