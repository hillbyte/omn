import { serve } from '@hono/node-server'
import app from './app'
import { config } from './config'
import { logger } from './lib/logger'
import { seedIfEmpty } from './lib/seed'
import { expireStaleClaims } from './lib/claim-expiration'

async function runClaimExpiration() {
  try {
    const expiredCount = await expireStaleClaims()
    if (expiredCount > 0) {
      logger.info({ expiredCount }, 'Expired stale claims')
    }
  } catch (err) {
    logger.error({ err }, 'Error expiring stale claims')
  }
}

async function boot() {
  const demoSeedEnabled =
    config.ENABLE_DEMO_SEED === 'true' ||
    (config.NODE_ENV !== 'production' && config.ENABLE_DEMO_SEED !== 'false')
  if (demoSeedEnabled) await seedIfEmpty()
  await runClaimExpiration()
  setInterval(runClaimExpiration, 15 * 60 * 1000).unref()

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
