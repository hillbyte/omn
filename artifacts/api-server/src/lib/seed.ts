import { count, eq, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  db,
  users,
  masjids,
  masjidMembers,
  verificationCases,
  paymentMethods,
  events,
  fundPrograms,
  fundDays,
  claims,
  eventContributions,
  reports,
  auditLogs,
  type PrayerTimesConfig,
} from '@workspace/db'
import { hashPassword } from './auth'
import { todayIsoDate, addDaysIso } from './geo'
import { logger } from './logger'
import { deletePrivateObject, putPrivateObject } from './object-storage'

const defaultPrayerTimes = (offsetMin = 0): PrayerTimesConfig => ({
  fajr: { adhan: '05:12', jamaat: offsetMin ? '05:40' : '05:35' },
  dhuhr: { adhan: '12:24', jamaat: offsetMin ? '13:15' : '13:00' },
  asr: { adhan: '15:48', jamaat: offsetMin ? '16:30' : '16:15' },
  maghrib: { adhan: '18:22', jamaat: '18:27' },
  isha: { adhan: '19:38', jamaat: offsetMin ? '20:30' : '20:15' },
  jummah: { khutbah: '13:00', jamaat: '13:30' },
  method: 'Karachi / Hanafi (calculated defaults + masjid jamaat)',
})

const demoMasjidImageBySlug: Record<string, string> = {
  'masjid-e-bilal-bengaluru': 'hero-arch-2.jpg',
  'masjid-e-azizia-hyderabad': 'hero-arch-5.jpg',
  'minara-masjid-mumbai': 'hero-arch-2.jpg',
  'masjid-fatehpuri-delhi': 'hero-arch-5.jpg',
  'masjid-e-noor-lucknow': 'home-banner.jpg',
}

const demoEventImageBySlug: Record<string, { iftar: string; community: string }> = {
  'masjid-e-bilal-bengaluru': { iftar: 'home-banner.jpg', community: 'hero-arch-4.jpg' },
  'masjid-e-azizia-hyderabad': { iftar: 'home-banner.jpg', community: 'hero-arch-1.jpg' },
  'minara-masjid-mumbai': { iftar: 'home-banner.jpg', community: 'hero-arch-4.jpg' },
  'masjid-fatehpuri-delhi': { iftar: 'home-banner.jpg', community: 'hero-arch-1.jpg' },
}

async function storeDemoImage(key: string, fileName: string) {
  const imageRoots = [
    resolve(process.cwd(), 'artifacts/omn-web/static/images'),
    resolve(process.cwd(), '../omn-web/static/images'),
  ]
  let bytes: Buffer | undefined

  for (const imageRoot of imageRoots) {
    try {
      bytes = await readFile(resolve(imageRoot, fileName))
      break
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error
    }
  }

  if (!bytes) throw new Error(`Demo image asset is missing: ${fileName}`)
  await putPrivateObject({ key, body: bytes, contentType: 'image/jpeg' })
  return {
    key,
    mimeType: 'image/jpeg',
    sizeBytes: bytes.byteLength,
    updatedAt: new Date(),
  }
}

const judgeDemoAccounts = {
  admin: {
    id: randomUUID(),
    email: 'admin0@openmasjidnetwork.org',
    name: 'OMN Judge Demo Admin',
    password: 'OmnJudgeAdmin2026!',
    mfaCode: '482910',
  },
  owner: {
    id: randomUUID(),
    email: 'masjid0@openmasjidnetwork.org',
    name: 'OMN Judge Demo Masjid Owner',
    password: 'OmnJudgeOwner2026!',
  },
  volunteer: {
    id: randomUUID(),
    email: 'volunteer0@openmasjidnetwork.org',
    name: 'OMN Judge Demo Volunteer',
    password: 'OmnJudgeVolunteer2026!',
  },
  donor: {
    id: randomUUID(),
    email: 'donor0@openmasjidnetwork.org',
    name: 'OMN Judge Demo Donor',
    password: 'OmnJudgeDonor2026!',
  },
} as const

const JUDGE_DEMO_EMAIL_MIGRATIONS = [
  {
    oldEmails: ['judge-admin@openmasjidnetwork.org', 'judge-admin@openmasjid.org'],
    newEmail: judgeDemoAccounts.admin.email,
    expectedName: judgeDemoAccounts.admin.name,
  },
  {
    oldEmails: ['judge-owner@openmasjidnetwork.org', 'judge-owner@openmasjid.org'],
    newEmail: judgeDemoAccounts.owner.email,
    expectedName: judgeDemoAccounts.owner.name,
  },
  {
    oldEmails: ['judge-volunteer@openmasjidnetwork.org', 'judge-volunteer@openmasjid.org'],
    newEmail: judgeDemoAccounts.volunteer.email,
    expectedName: judgeDemoAccounts.volunteer.name,
  },
] as const

const JUDGE_DEMO_SLUG = 'omn-judge-demo-masjid'
const JUDGE_DEMO_EVENT_TEMPLATES = [
  {
    type: 'iftar_fund',
    title: 'Demo: Community Iftar Fund',
    description: 'Sample fundraiser for judging only. All totals and payment references are synthetic.',
    goalMinor: 18_000_000,
    image: 'home-banner.jpg',
  },
  {
    type: 'urgent_need',
    title: 'Demo: Prayer Hall Carpet Renewal',
    description: 'Sample masjid need. This demo listing does not accept real payments.',
    goalMinor: 8_000_000,
    image: 'hero-arch-4.jpg',
  },
  {
    type: 'fundraiser',
    title: 'Demo: Ramadan Grocery Hampers',
    description: 'Sample community fundraiser for review; all raised totals are fictional.',
    goalMinor: 12_000_000,
    image: 'hero-arch-1.jpg',
  },
  {
    type: 'community',
    title: 'Demo: Family Quran Learning Circle',
    description: 'A sample community event for the hackathon walkthrough.',
    goalMinor: 0,
    image: 'hero-arch-5.jpg',
  },
  {
    type: 'volunteer_drive',
    title: 'Demo: Iftar Packing Volunteers',
    description: 'Sample volunteer drive. No real donations or registrations are collected.',
    goalMinor: 0,
    image: 'hero-arch-4.jpg',
  },
  {
    type: 'urgent_need',
    title: 'Demo: Wudu Area Repairs',
    description: 'Sample facilities need for the judge walkthrough; no real payment is accepted.',
    goalMinor: 6_000_000,
    image: 'hero-arch-2.jpg',
  },
  {
    type: 'community',
    title: 'Demo: Neighbourhood Open House',
    description: 'Sample open-house event with fictional details for product review.',
    goalMinor: 0,
    image: 'home-banner.jpg',
  },
  {
    type: 'fundraiser',
    title: 'Demo: Youth Learning Supplies',
    description: 'Sample learning-supplies fundraiser. All contribution figures are synthetic.',
    goalMinor: 10_000_000,
    image: 'hero-arch-1.jpg',
  },
] as const

export async function seedJudgeDemoData(): Promise<'seeded' | 'updated' | 'already-seeded' | 'skipped'> {
  const [existingMasjid] = await db
    .select()
    .from(masjids)
    .where(eq(masjids.slug, JUDGE_DEMO_SLUG))
    .limit(1)

  if (existingMasjid) {
    const existingEvents = await db.select().from(events).where(eq(events.masjidId, existingMasjid.id))
    if (
      existingMasjid.profileImageKey &&
      existingEvents.length === JUDGE_DEMO_EVENT_TEMPLATES.length &&
      existingEvents.every((event) => event.imageKey)
    ) {
      const [existingDonor] = await db
        .select({
          id: users.id,
          name: users.name,
          role: users.role,
          emailVerifiedAt: users.emailVerifiedAt,
        })
        .from(users)
        .where(eq(users.email, judgeDemoAccounts.donor.email))
        .limit(1)
      if (
        existingDonor &&
        (
          existingDonor.name !== judgeDemoAccounts.donor.name ||
          existingDonor.role !== 'member' ||
          !existingDonor.emailVerifiedAt
        )
      ) {
        logger.warn('Judge demo donor email conflicts with an existing account; no account was changed.')
        return 'skipped'
      }

      const emailsUpdated = await migrateJudgeDemoEmails()
      if (!emailsUpdated) {
        logger.warn('Judge demo email migration found a conflict; no account emails were changed.')
        return 'skipped'
      }

      if (!existingDonor) {
        const [createdDonor] = await db
          .insert(users)
          .values({
            id: judgeDemoAccounts.donor.id,
            email: judgeDemoAccounts.donor.email,
            name: judgeDemoAccounts.donor.name,
            passwordHash: hashPassword(judgeDemoAccounts.donor.password),
            role: 'member',
            emailVerifiedAt: new Date(),
          })
          .onConflictDoNothing({ target: users.email })
          .returning({ id: users.id })
        if (!createdDonor) {
          logger.warn('Judge demo donor account could not be added because its email was claimed.')
          return 'skipped'
        }
        return 'updated'
      }

      return 'already-seeded'
    }
    logger.warn('Judge demo masjid exists but is incomplete; seed skipped to avoid duplicate records.')
    return 'skipped'
  }

  const demoEmails = [
    judgeDemoAccounts.admin.email,
    judgeDemoAccounts.owner.email,
    judgeDemoAccounts.volunteer.email,
    judgeDemoAccounts.donor.email,
    ...JUDGE_DEMO_EMAIL_MIGRATIONS.flatMap((migration) => migration.oldEmails),
  ]
  const existingAccounts = await db
    .select({ email: users.email })
    .from(users)
    .where(inArray(users.email, demoEmails))
  if (existingAccounts.length > 0) {
    logger.warn('Judge demo account email conflict found; seed skipped without changing existing accounts.')
    return 'skipped'
  }

  const masjidId = randomUUID()
  const paymentMethodId = randomUUID()
  const verificationCaseId = randomUUID()
  const programId = randomUUID()
  const now = new Date()
  const profileImageKey = `masjid-images/${masjidId}/judge-demo-profile.jpg`
  const uploadedKeys: string[] = []

  try {
    const storedProfileImage = await storeDemoImage(profileImageKey, 'hero-arch-2.jpg')
    uploadedKeys.push(storedProfileImage.key)
    const eventRows: Array<typeof events.$inferInsert> = []
    for (const [index, template] of JUDGE_DEMO_EVENT_TEMPLATES.entries()) {
      const eventId = randomUUID()
      const imageKey = `events/${masjidId}/judge-demo-${index + 1}.jpg`
      const storedImage = await storeDemoImage(imageKey, template.image)
      uploadedKeys.push(storedImage.key)
      const startsAt = new Date(now.getTime() + (index + 1) * 86_400_000)
      const endsAt = new Date(startsAt.getTime() + 7 * 86_400_000)

      eventRows.push({
        id: eventId,
        masjidId,
        type: template.type,
        title: template.title,
        description: template.description,
        imageKey: storedImage.key,
        imageMimeType: storedImage.mimeType,
        imageSizeBytes: storedImage.sizeBytes,
        imageUpdatedAt: storedImage.updatedAt,
        startsAt,
        endsAt,
        status: 'active',
        goalMinor: template.goalMinor,
        currency: 'INR',
      })
    }

    const iftarEvent = eventRows[0]!
    const startDate = todayIsoDate()
    const endDate = addDaysIso(startDate, 29)
    const dailyTarget = 600_000
    const sampleDays = Array.from({ length: 30 }, (_, index) => ({
      programId,
      dayNumber: index + 1,
      date: addDaysIso(startDate, index),
      targetMinor: dailyTarget,
      needMeals: 120,
      needWater: 15,
      needVolunteers: 8,
    }))

    await db.transaction(async (tx) => {
      await tx.insert(users).values([
        {
          id: judgeDemoAccounts.admin.id,
          email: judgeDemoAccounts.admin.email,
          name: judgeDemoAccounts.admin.name,
          passwordHash: hashPassword(judgeDemoAccounts.admin.password),
          role: 'admin',
          emailVerifiedAt: now,
          mfaEnabled: true,
          mfaCode: judgeDemoAccounts.admin.mfaCode,
        },
        {
          id: judgeDemoAccounts.owner.id,
          email: judgeDemoAccounts.owner.email,
          name: judgeDemoAccounts.owner.name,
          passwordHash: hashPassword(judgeDemoAccounts.owner.password),
          role: 'member',
          emailVerifiedAt: now,
        },
        {
          id: judgeDemoAccounts.volunteer.id,
          email: judgeDemoAccounts.volunteer.email,
          name: judgeDemoAccounts.volunteer.name,
          passwordHash: hashPassword(judgeDemoAccounts.volunteer.password),
          role: 'member',
          emailVerifiedAt: now,
        },
        {
          id: judgeDemoAccounts.donor.id,
          email: judgeDemoAccounts.donor.email,
          name: judgeDemoAccounts.donor.name,
          passwordHash: hashPassword(judgeDemoAccounts.donor.password),
          role: 'member',
          emailVerifiedAt: now,
        },
      ])

      await tx.insert(masjids).values({
        id: masjidId,
        name: 'OMN Judge Demo Masjid · Sample Only',
        slug: JUDGE_DEMO_SLUG,
        country: 'India',
        city: 'Bengaluru',
        address: 'Hackathon demo location, Bengaluru, Karnataka',
        lat: 12.9716,
        lng: 77.5946,
        timezone: 'Asia/Kolkata',
        status: 'verified',
        description:
          'A clearly labeled sample profile for hackathon judging. Events, raised totals, and payment details are synthetic. Do not send money.',
        profileImageKey: storedProfileImage.key,
        profileImageMimeType: storedProfileImage.mimeType,
        profileImageSizeBytes: storedProfileImage.sizeBytes,
        profileImageUpdatedAt: storedProfileImage.updatedAt,
        prayerTimes: defaultPrayerTimes(),
      })

      await tx.insert(masjidMembers).values([
        { userId: judgeDemoAccounts.owner.id, masjidId, role: 'owner' },
        { userId: judgeDemoAccounts.volunteer.id, masjidId, role: 'manager' },
      ])

      await tx.insert(verificationCases).values({
        id: verificationCaseId,
        masjidId,
        status: 'approved',
        submittedAt: new Date(now.getTime() - 10 * 86_400_000),
        reviewedBy: judgeDemoAccounts.admin.id,
        reviewedAt: new Date(now.getTime() - 8 * 86_400_000),
        callNotes: 'Demo verification record. No real organization or payment account was verified.',
      })

      await tx.insert(paymentMethods).values({
        id: paymentMethodId,
        masjidId,
        type: 'upi',
        label: 'DEMO ONLY — not payable',
        details: {
          upiId: 'demo-only-not-payable@invalid',
          payeeName: 'OMN Judge Demo (Do not pay)',
        },
        status: 'verified',
        verifiedAt: now,
        verifiedBy: judgeDemoAccounts.admin.id,
      })

      await tx.insert(events).values(eventRows)
      await tx.insert(fundPrograms).values({
        id: programId,
        eventId: iftarEvent.id!,
        masjidId,
        title: 'Demo Iftar Coverage',
        monthTargetMinor: iftarEvent.goalMinor!,
        currency: 'INR',
        startDate,
        endDate,
      })
      await tx.insert(fundDays).values(sampleDays)

      await tx.insert(eventContributions).values([
        {
          eventId: iftarEvent.id!,
          donorName: 'Demo donor A',
          amountMinor: 4_500_000,
          currency: 'INR',
          paymentMethodId,
          paymentMethodLabel: 'DEMO ONLY — not payable',
          paymentRef: 'DEMO-REF-CONFIRMED-01',
          status: 'confirmed',
          reviewedAt: now,
          reviewedBy: judgeDemoAccounts.owner.id,
        },
        {
          eventId: iftarEvent.id!,
          donorName: 'Demo donor B',
          amountMinor: 1_500_000,
          currency: 'INR',
          paymentMethodId,
          paymentMethodLabel: 'DEMO ONLY — not payable',
          paymentRef: 'DEMO-REF-CONFIRMED-02',
          status: 'confirmed',
          reviewedAt: now,
          reviewedBy: judgeDemoAccounts.owner.id,
        },
        {
          eventId: iftarEvent.id!,
          donorName: 'Demo donor C',
          amountMinor: 3_000_000,
          currency: 'INR',
          paymentMethodId,
          paymentMethodLabel: 'DEMO ONLY — not payable',
          paymentRef: 'DEMO-REF-PENDING-03',
          status: 'pending',
        },
      ])
    })
  } catch (error) {
    await Promise.all(
      uploadedKeys.map(async (key) => {
        try {
          await deletePrivateObject(key)
        } catch {
          logger.warn('Could not remove an unreferenced judge demo image after a failed seed.')
        }
      }),
    )
    throw error
  }

  logger.info('Seeded one judge demo masjid, three demo accounts, and eight sample events.')
  return 'seeded'
}

async function migrateJudgeDemoEmails(): Promise<boolean> {
  return db.transaction(async (tx) => {
    const allFixtureEmails = JUDGE_DEMO_EMAIL_MIGRATIONS.flatMap((migration) => [
      ...migration.oldEmails,
      migration.newEmail,
    ])
    const fixtureUsers = await tx
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(inArray(users.email, allFixtureEmails))
    const userByEmail = new Map(fixtureUsers.map((user) => [user.email, user]))

    for (const migration of JUDGE_DEMO_EMAIL_MIGRATIONS) {
      const newUser = userByEmail.get(migration.newEmail)
      const oldUsers = migration.oldEmails
        .map((email) => userByEmail.get(email))
        .filter((user): user is (typeof fixtureUsers)[number] => Boolean(user))
      const matchingUsers = [...oldUsers, ...(newUser ? [newUser] : [])]
      const matchingIds = new Set(matchingUsers.map((user) => user.id))
      if (matchingUsers.some((user) => user.name !== migration.expectedName) || matchingIds.size > 1) {
        return false
      }
    }

    for (const migration of JUDGE_DEMO_EMAIL_MIGRATIONS) {
      const oldUser = migration.oldEmails
        .map((email) => userByEmail.get(email))
        .find((user): user is (typeof fixtureUsers)[number] => Boolean(user))
      if (oldUser && !userByEmail.has(migration.newEmail)) {
        await tx.update(users).set({ email: migration.newEmail }).where(eq(users.id, oldUser.id))
      }
    }

    return true
  })
}

async function enrichKnownDemoData(): Promise<boolean> {
  const [demoMasjid] = await db
    .select()
    .from(masjids)
    .where(eq(masjids.slug, 'masjid-e-bilal-bengaluru'))
    .limit(1)
  const [owner] = await db
    .select()
    .from(users)
    .where(eq(users.email, 'manager@masjidebilal.org'))
    .limit(1)

  if (!demoMasjid || !owner) return false

  let [volunteer] = await db
    .select()
    .from(users)
    .where(eq(users.email, 'volunteer@openmasjid.org'))
    .limit(1)

  if (!volunteer) {
    ;[volunteer] = await db
      .insert(users)
      .values({
        email: 'volunteer@openmasjid.org',
        name: 'Amina Rahman',
        passwordHash: hashPassword('OmnVolunteer2026!'),
        role: 'member',
        emailVerifiedAt: new Date(),
      })
      .returning()
  }

  const sampleMasjids = await db.select().from(masjids)
  const memberships = await db
    .select()
    .from(masjidMembers)
    .where(eq(masjidMembers.userId, volunteer.id))

  for (const sample of sampleMasjids) {
    const profileImage = demoMasjidImageBySlug[sample.slug]
    if (!profileImage) continue

    if (!sample.profileImageKey) {
      const storedImage = await storeDemoImage(
        `masjid-images/${sample.id}/demo-profile.jpg`,
        profileImage,
      )
      await db
        .update(masjids)
        .set({
          profileImageKey: storedImage.key,
          profileImageMimeType: storedImage.mimeType,
          profileImageSizeBytes: storedImage.sizeBytes,
          profileImageUpdatedAt: storedImage.updatedAt,
        })
        .where(eq(masjids.id, sample.id))
    }

    if (
      sample.slug === 'masjid-e-bilal-bengaluru' ||
      sample.slug === 'masjid-e-azizia-hyderabad'
    ) {
      if (!memberships.some((membership) => membership.masjidId === sample.id)) {
        await db.insert(masjidMembers).values({
          userId: volunteer.id,
          masjidId: sample.id,
          role: 'manager',
        })
      }
    }

    const eventImages = demoEventImageBySlug[sample.slug]
    if (!eventImages) continue

    const sampleEvents = await db.select().from(events).where(eq(events.masjidId, sample.id))
    for (const [eventIndex, event] of sampleEvents.entries()) {
      if (event.imageKey) continue

      const fileName =
        event.type === 'iftar_fund'
          ? eventImages.iftar
          : eventIndex % 2 === 0
            ? eventImages.community
            : 'hero-arch-4.jpg'
      const storedImage = await storeDemoImage(
        `events/${sample.id}/demo-${event.id}.jpg`,
        fileName,
      )
      await db
        .update(events)
        .set({
          imageKey: storedImage.key,
          imageMimeType: storedImage.mimeType,
          imageSizeBytes: storedImage.sizeBytes,
          imageUpdatedAt: storedImage.updatedAt,
        })
        .where(eq(events.id, event.id))
    }
  }

  return true
}

export async function seedIfEmpty(): Promise<'seeded' | 'updated' | 'skipped'> {
  const [[{ value: masjidCount }], [{ value: userCount }]] = await Promise.all([
    db.select({ value: count() }).from(masjids),
    db.select({ value: count() }).from(users),
  ])
  if (Number(masjidCount) > 0 || Number(userCount) > 0) {
    if (await enrichKnownDemoData()) {
      logger.info('Updated existing OMN demo accounts and images.')
      return 'updated'
    } else {
      logger.info('Demo seed skipped because existing OMN data was found.')
      return 'skipped'
    }
  }

  logger.info('Seeding Open Masjid Network initial dataset...')

  const today = todayIsoDate()
  // Center the 30-day Ramadan fund so Day 14 is tonight
  const startDate = addDaysIso(today, -13)
  const endDate = addDaysIso(startDate, 29)

  const [adminUser] = await db
    .insert(users)
    .values({
      email: 'admin@openmasjid.org',
      name: 'Tariq Mahmood (OMN Staff)',
      passwordHash: hashPassword('OmnAdmin2026!'),
      role: 'admin',
      emailVerifiedAt: new Date(),
      mfaEnabled: true,
      mfaCode: '482910',
    })
    .returning()

  const [managerUser] = await db
    .insert(users)
    .values({
      email: 'manager@masjidebilal.org',
      name: 'Imran Qureshi',
      passwordHash: hashPassword('OmnManager2026!'),
      role: 'member',
      emailVerifiedAt: new Date(),
    })
    .returning()

  const [secondManager] = await db
    .insert(users)
    .values({
      email: 'committee@noorlucknow.org',
      name: 'Salman Rizvi',
      passwordHash: hashPassword('OmnManager2026!'),
      role: 'member',
      emailVerifiedAt: new Date(),
    })
    .returning()

  const masjidSeeds = [
    {
      name: 'Masjid-e-Bilal, Bannerghatta Road',
      slug: 'masjid-e-bilal-bengaluru',
      city: 'Bengaluru',
      address: '14 Bannerghatta Main Road, Bilekahalli, Bengaluru, Karnataka 560076',
      lat: 12.9012,
      lng: 77.6018,
      osmPlaceId: 'osm:node/8812401',
      status: 'verified',
      phone: '+91 80 2668 4120',
      whatsapp: '+91 98450 41209',
      email: 'trust@masjidebilal.org',
      description:
        'Community masjid serving Bilekahalli and BTM Layout with daily community iftar for 220 fasting workers, students, and travellers.',
      prayerTimes: defaultPrayerTimes(0),
      upiId: 'masjidebilal.trust@sbi',
      monthTargetMinor: 45000000, // INR 4,50,000 (15,000/day)
      needMeals: 220,
      needWater: 30,
      needVolunteers: 10,
      tonightConfirmedMinor: 600000, // 6,000 confirmed
      tonightFundedMinor: 250000, // 2,500 paid awaiting confirmation
    },
    {
      name: 'Masjid-e-Azizia, Mehdipatnam',
      slug: 'masjid-e-azizia-hyderabad',
      city: 'Hyderabad',
      address: 'Humayun Nagar Main Road, Mehdipatnam, Hyderabad, Telangana 500028',
      lat: 17.3958,
      lng: 78.4412,
      osmPlaceId: 'osm:node/9923104',
      status: 'verified',
      phone: '+91 40 2351 7740',
      whatsapp: '+91 98491 77401',
      email: 'office@masjideazizia.in',
      description:
        'Historic neighbourhood masjid hosting nightly community iftar, medical aid desk, and youth volunteer drives throughout Ramadan.',
      prayerTimes: defaultPrayerTimes(1),
      upiId: 'azizia.waqf@hdfcbank',
      monthTargetMinor: 60000000, // INR 6,00,000 (20,000/day)
      needMeals: 300,
      needWater: 40,
      needVolunteers: 14,
      tonightConfirmedMinor: 400000, // 4,000 confirmed -> large shortage (16,000!)
      tonightFundedMinor: 150000,
    },
    {
      name: 'Minara Masjid Community Trust',
      slug: 'minara-masjid-mumbai',
      city: 'Mumbai',
      address: 'Mohammed Ali Road, Pydhonie, Mandvi, Mumbai, Maharashtra 400003',
      lat: 18.9537,
      lng: 72.8339,
      osmPlaceId: 'osm:node/7734112',
      status: 'verified',
      phone: '+91 22 2346 1180',
      whatsapp: '+91 98201 11804',
      email: 'admin@minaramasjidtrust.org',
      description:
        'Central South Mumbai masjid providing hot iftar dastarkhwan, dates, and cold water stations for commuters and local families.',
      prayerTimes: defaultPrayerTimes(0),
      upiId: 'minaramasjid@icici',
      monthTargetMinor: 36000000, // INR 3,60,000 (12,000/day)
      needMeals: 180,
      needWater: 25,
      needVolunteers: 8,
      tonightConfirmedMinor: 850000,
      tonightFundedMinor: 150000,
    },
    {
      name: 'Masjid Fatehpuri Community Desk',
      slug: 'masjid-fatehpuri-delhi',
      city: 'New Delhi',
      address: 'Chandni Chowk, Fatehpuri, Old Delhi, Delhi 110006',
      lat: 28.6562,
      lng: 77.2226,
      osmPlaceId: 'osm:node/6610945',
      status: 'verified',
      phone: '+91 11 2394 5022',
      whatsapp: '+91 98112 50221',
      email: 'desk@fatehpurimasjid.org',
      description:
        'Verified community outreach desk coordinating daily iftar parcels for daily-wage labourers and rickshaw pullers in Old Delhi.',
      prayerTimes: defaultPrayerTimes(1),
      upiId: 'fatehpuridesk@axisbank',
      monthTargetMinor: 30000000, // INR 3,00,000 (10,000/day)
      needMeals: 160,
      needWater: 20,
      needVolunteers: 8,
      tonightConfirmedMinor: 1000000, // Fully covered tonight!
      tonightFundedMinor: 0,
    },
  ]

  const createdMasjids: { id: string; slug: string; name: string }[] = []

  for (let idx = 0; idx < masjidSeeds.length; idx++) {
    const m = masjidSeeds[idx]!
    const [masjid] = await db
      .insert(masjids)
      .values({
        name: m.name,
        slug: m.slug,
        country: 'India',
        city: m.city,
        address: m.address,
        lat: m.lat,
        lng: m.lng,
        osmPlaceId: m.osmPlaceId,
        timezone: 'Asia/Kolkata',
        status: m.status,
        phone: m.phone,
        whatsapp: m.whatsapp,
        email: m.email,
        description: m.description,
        prayerTimes: m.prayerTimes,
      })
      .returning()

    createdMasjids.push({ id: masjid.id, slug: masjid.slug, name: masjid.name })

    // Link managerUser as owner of the first masjid (and manager of the second for testing)
    if (idx === 0) {
      await db.insert(masjidMembers).values({
        userId: managerUser.id,
        masjidId: masjid.id,
        role: 'owner',
      })
    }

    // Verified case
    const [vCase] = await db
      .insert(verificationCases)
      .values({
        masjidId: masjid.id,
        status: 'approved',
        submittedAt: new Date(Date.now() - 15 * 86400_000),
        reviewedBy: adminUser.id,
        reviewedAt: new Date(Date.now() - 12 * 86400_000),
        callNotes: 'Spoke with committee secretary on landline and verified Waqf registration and UPI account name.',
      })
      .returning()

    // Verified payment method
    await db.insert(paymentMethods).values({
      masjidId: masjid.id,
      type: 'upi',
      label: 'Primary Trust UPI',
      details: {
        upiId: m.upiId,
        payeeName: m.name,
      },
      status: 'verified',
      verifiedAt: new Date(Date.now() - 12 * 86400_000),
      verifiedBy: adminUser.id,
    })

    // Pending payment-method change review on the 3rd masjid for Admin demo
    if (idx === 2) {
      await db.insert(paymentMethods).values({
        masjidId: masjid.id,
        type: 'bank',
        label: 'New FCRA / Domestic Bank Account',
        details: {
          accountName: 'Minara Masjid Community Trust',
          accountNumber: 'XXXX-XXXX-4821',
          ifsc: 'ICIC0000104',
          bankName: 'ICICI Bank, Mandvi Branch',
        },
        status: 'pending',
      })
    }

    // Ramadan Iftar Fund event + 30-day program
    const [iftarEvent] = await db
      .insert(events)
      .values({
        masjidId: masjid.id,
        type: 'iftar_fund',
        title: 'Ramadan 1447 Community Iftar Dastarkhwan',
        description:
          'Daily hot iftar meals, dates, and cold water for fasting neighbours, daily-wage workers, and travellers. Every rupee settles directly to the masjid trust.',
        startsAt: new Date(`${startDate}T12:00:00Z`),
        endsAt: new Date(`${endDate}T18:00:00Z`),
        status: 'active',
        goalMinor: m.monthTargetMinor,
        currency: 'INR',
      })
      .returning()

    // Second community event
    await db
      .insert(events)
      .values({
        masjidId: masjid.id,
        type: idx % 2 === 0 ? 'volunteer_drive' : 'community',
        title:
          idx % 2 === 0
            ? 'Iftar Serving & Clean-up Volunteers'
            : 'Weekly Tafsir & Community Q&A',
        description:
          idx % 2 === 0
            ? 'Join 45 minutes before Maghrib to pack dates, distribute water bottles, and tidy the courtyard after Jamaat.'
            : 'Open study circle after Isha prayer with refreshments provided.',
        startsAt: new Date(`${today}T12:00:00Z`),
        endsAt: new Date(`${addDaysIso(today, 7)}T16:00:00Z`),
        status: 'active',
        goalMinor: 0,
        currency: 'INR',
      })

    const [program] = await db
      .insert(fundPrograms)
      .values({
        eventId: iftarEvent.id,
        masjidId: masjid.id,
        title: 'Ramadan 1447 Iftar Fund',
        monthTargetMinor: m.monthTargetMinor,
        currency: 'INR',
        startDate,
        endDate,
      })
      .returning()

    const dailyTarget = Math.floor(m.monthTargetMinor / 30)
    const insertedDays = await db
      .insert(fundDays)
      .values(
        Array.from({ length: 30 }, (_, i) => ({
          programId: program.id,
          dayNumber: i + 1,
          date: addDaysIso(startDate, i),
          targetMinor: dailyTarget,
          needMeals: m.needMeals,
          needWater: m.needWater,
          needVolunteers: m.needVolunteers,
        })),
      )
      .returning()

    // Seed claims across nights 1..14 so the Night Strip looks realistic and informative
    const claimRows: Array<typeof claims.$inferInsert> = []
    for (const day of insertedDays) {
      if (day.dayNumber < 14) {
        // Past nights mostly confirmed
        const pct = day.dayNumber % 5 === 0 ? 0.85 : 1.0
        claimRows.push({
          fundDayId: day.id,
          donorName: 'Community Donors',
          kind: 'money',
          quantity: 0,
          amountMinor: Math.round(dailyTarget * pct),
          currency: 'INR',
          paymentProvider: 'direct',
          paymentRef: `UTR-PAST-${day.dayNumber}`,
          status: 'confirmed',
          confirmedAt: new Date(),
          confirmedBy: managerUser.id,
        })
      } else if (day.dayNumber === 14) {
        // Tonight!
        if (m.tonightConfirmedMinor > 0) {
          claimRows.push({
            fundDayId: day.id,
            donorName: 'Faizan Ahmed',
            kind: 'money',
            quantity: 0,
            amountMinor: m.tonightConfirmedMinor,
            currency: 'INR',
            paymentProvider: 'direct',
            paymentRef: 'UPI-609184729101',
            status: 'confirmed',
            confirmedAt: new Date(),
            confirmedBy: managerUser.id,
          })
        }
        if (m.tonightFundedMinor > 0) {
          claimRows.push({
            fundDayId: day.id,
            donorName: 'Amina Siddiqui',
            kind: 'money',
            quantity: 0,
            amountMinor: m.tonightFundedMinor,
            currency: 'INR',
            paymentProvider: 'direct',
            paymentRef: 'UPI-609199441822',
            status: 'paid',
            expiresAt: new Date(Date.now() + 6 * 3600_000),
          })
        }
        // Add meal and volunteer claims tonight for Masjid-e-Bilal
        if (idx === 0) {
          claimRows.push(
            {
              fundDayId: day.id,
              donorName: 'Zubair Khan',
              kind: 'meals',
              quantity: 80,
              amountMinor: 0,
              currency: 'INR',
              paymentProvider: 'direct',
              status: 'confirmed',
              confirmedAt: new Date(),
              confirmedBy: managerUser.id,
            },
            {
              fundDayId: day.id,
              donorName: 'Hafsa Begum',
              kind: 'water',
              quantity: 12,
              amountMinor: 0,
              currency: 'INR',
              paymentProvider: 'direct',
              status: 'pledged',
              expiresAt: new Date(Date.now() + 4 * 3600_000),
            },
            {
              fundDayId: day.id,
              donorName: 'Yusuf Patel',
              kind: 'volunteer',
              quantity: 3,
              amountMinor: 0,
              currency: 'INR',
              paymentProvider: 'direct',
              status: 'confirmed',
              confirmedAt: new Date(),
              confirmedBy: managerUser.id,
            },
          )
        }
      } else if (day.dayNumber === 15 || day.dayNumber === 27) {
        // Partial future pledges (e.g. Laylatul Qadr night 27!)
        claimRows.push({
          fundDayId: day.id,
          donorName: day.dayNumber === 27 ? 'Noor Family Trust' : 'Rashid Ali',
          kind: 'money',
          quantity: 0,
          amountMinor: Math.round(dailyTarget * (day.dayNumber === 27 ? 0.65 : 0.3)),
          currency: 'INR',
          paymentProvider: 'direct',
          status: day.dayNumber === 27 ? 'confirmed' : 'pledged',
          confirmedAt: day.dayNumber === 27 ? new Date() : null,
          expiresAt: day.dayNumber === 27 ? null : new Date(Date.now() + 24 * 3600_000),
        })
      }
    }

    if (claimRows.length > 0) {
      await db.insert(claims).values(claimRows)
    }
  }

  // 5th Masjid: Pending human verification (appears in Admin Verification Queue; phone/whatsapp hidden publicly!)
  const [pendingMasjid] = await db
    .insert(masjids)
    .values({
      name: 'Masjid-e-Noor, Gomti Nagar',
      slug: 'masjid-e-noor-lucknow',
      country: 'India',
      city: 'Lucknow',
      address: 'Sector 4, Vibhuti Khand, Gomti Nagar, Lucknow, Uttar Pradesh 226010',
      lat: 26.8606,
      lng: 81.0011,
      osmPlaceId: 'osm:node/5518290',
      status: 'pending',
      phone: '+91 522 401 9920',
      whatsapp: '+91 94150 99201',
      email: 'committee@noorlucknow.org',
      description: 'Newly registered neighbourhood masjid seeking verification ahead of its community iftar programme.',
      prayerTimes: defaultPrayerTimes(0),
    })
    .returning()

  await db.insert(masjidMembers).values({
    userId: secondManager.id,
    masjidId: pendingMasjid.id,
    role: 'owner',
  })

  const [pendingCase] = await db
    .insert(verificationCases)
    .values({
      masjidId: pendingMasjid.id,
      status: 'submitted',
      submittedAt: new Date(Date.now() - 4 * 3600_000),
      callNotes: '',
    })
    .returning()

  await db.insert(paymentMethods).values({
    masjidId: pendingMasjid.id,
    type: 'upi',
    label: 'Gomti Nagar Masjid UPI',
    details: { upiId: 'masjidenoor.lko@sbi', payeeName: 'Masjid-e-Noor Committee' },
    status: 'pending',
  })

  // One open community report for Admin Moderation queue
  if (createdMasjids[1]) {
    await db.insert(reports).values({
      targetType: 'masjid',
      targetId: createdMasjids[1].id,
      reporterName: 'Sameer H.',
      reason: 'Prayer time update needed',
      details: 'Asr jamaat moved to 16:45 this week according to the masjid noticeboard.',
      status: 'open',
    })
  }

  // Initial audit log entries
  await db.insert(auditLogs).values([
    {
      actorId: adminUser.id,
      actorEmail: adminUser.email,
      action: 'verification.approved',
      entityType: 'masjid',
      entityId: createdMasjids[0]!.id,
      beforeJson: { status: 'submitted' },
      afterJson: { status: 'approved', note: 'Phone call and trust certificate verified.' },
    },
    {
      actorId: managerUser.id,
      actorEmail: managerUser.email,
      action: 'claim.confirmed',
      entityType: 'masjid',
      entityId: createdMasjids[0]!.id,
      beforeJson: { status: 'paid' },
      afterJson: { status: 'confirmed', amountMinor: 600000, currency: 'INR' },
    },
  ])

  await enrichKnownDemoData()
  logger.info('Seed complete: 5 masjids, 8 events, and private demo images.')
  return 'seeded'
}
