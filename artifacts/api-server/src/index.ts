import { serve } from '@hono/node-server'
import app from './app'
import { config } from './config'
import { logger } from './lib/logger'
import { seedJudgeDemoData } from './lib/seed'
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
  if (config.ENABLE_DEMO_SEED === 'true') await seedJudgeDemoData()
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
