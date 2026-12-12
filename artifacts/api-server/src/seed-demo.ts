import { pool } from '@workspace/db'
import { config } from './config'
import { seedIfEmpty } from './lib/seed'

async function runDemoSeed() {
  if (config.ENABLE_DEMO_SEED !== 'true') {
    throw new Error('Set ENABLE_DEMO_SEED=true to run the demo seed command.')
  }

  const result = await seedIfEmpty()
  if (result === 'skipped') {
    console.info('Demo seed skipped: existing records do not match the demo dataset. No data was changed.')
  } else {
    console.info(`Demo seed ${result}: demo records are ready.`)
  }
}

runDemoSeed()
  .catch(() => {
    console.error('Demo seed failed. Check DATABASE_URL, database schema, and private R2 settings.')
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })
