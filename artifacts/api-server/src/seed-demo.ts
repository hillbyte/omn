import { count, eq, inArray } from 'drizzle-orm'
import { db, events, masjids, pool, users } from '@workspace/db'
import { config } from './config'
import { seedJudgeDemoData } from './lib/seed'

async function runDemoSeed() {
  if (config.ENABLE_DEMO_SEED !== 'true') {
    throw new Error('Set ENABLE_DEMO_SEED=true to run the demo seed command.')
  }

  const result = await seedJudgeDemoData()
  if (result === 'skipped') {
    console.info('Demo seed skipped: a fixture conflict was found. No database records were changed.')
  } else if (result === 'already-seeded') {
    console.info('Demo fixture already exists; no duplicate records were added.')
  } else if (result === 'updated') {
    console.info('Demo fixture updated with the community account; existing records were preserved.')
  } else {
    console.info('Demo fixture added without deleting any existing database records.')
  }

  const [demoMasjid] = await db
    .select({ id: masjids.id })
    .from(masjids)
    .where(eq(masjids.slug, 'omn-judge-demo-masjid'))
    .limit(1)
  const [{ value: accountCount }] = await db
    .select({ value: count() })
    .from(users)
    .where(
      inArray(users.email, [
        'admin0@openmasjidnetwork.org',
        'masjid0@openmasjidnetwork.org',
        'volunteer0@openmasjidnetwork.org',
        'donor0@openmasjidnetwork.org',
      ]),
    )
  const [{ value: eventCount }] = demoMasjid
    ? await db
        .select({ value: count() })
        .from(events)
        .where(eq(events.masjidId, demoMasjid.id))
    : [{ value: 0 }]

  console.info(
    `Demo fixture verification: ${Number(accountCount)}/4 accounts, ${Number(eventCount)}/8 events.`,
  )
}

runDemoSeed()
  .catch(() => {
    console.error('Demo seed failed. Check DATABASE_URL, database schema, and private R2 settings.')
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })
