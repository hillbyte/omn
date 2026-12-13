import {
  pgTable,
  uuid,
  text,
  varchar,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

export interface PrayerTimesConfig {
  fajr: { adhan: string; jamaat: string }
  dhuhr: { adhan: string; jamaat: string }
  asr: { adhan: string; jamaat: string }
  maghrib: { adhan: string; jamaat: string }
  isha: { adhan: string; jamaat: string }
  jummah: { khutbah: string; jamaat: string }
  method?: string
}

export interface PaymentMethodDetails {
  upiId?: string
  payeeName?: string
  accountName?: string
  accountNumber?: string
  ifsc?: string
  bankName?: string
  paymentUrl?: string
  gatewayAccountId?: string
}

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  name: varchar('name', { length: 160 }).notNull(),
  phone: varchar('phone', { length: 40 }),
  passwordHash: text('password_hash').notNull(),
  role: varchar('role', { length: 32 }).notNull().default('member'),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  mfaCode: varchar('mfa_code', { length: 16 }),
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const authActionTokens = pgTable(
  'auth_action_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: varchar('purpose', { length: 32 }).notNull(),
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('auth_action_tokens_user_purpose_idx').on(table.userId, table.purpose),
    index('auth_action_tokens_expiry_idx').on(table.expiresAt),
  ],
)

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
    audience: varchar('audience', { length: 16 }).notNull().default('web'),
    mfaVerified: boolean('mfa_verified').notNull().default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('sessions_user_idx').on(table.userId)],
)

export const masjids = pgTable(
  'masjids',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 200 }).notNull(),
    slug: varchar('slug', { length: 200 }).notNull().unique(),
    country: varchar('country', { length: 80 }).notNull().default('India'),
    city: varchar('city', { length: 120 }).notNull(),
    address: text('address').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    osmPlaceId: varchar('osm_place_id', { length: 120 }),
    timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Kolkata'),
    status: varchar('status', { length: 32 }).notNull().default('pending'),
    phone: varchar('phone', { length: 40 }),
    whatsapp: varchar('whatsapp', { length: 40 }),
    email: varchar('email', { length: 255 }),
    description: text('description'),
    photoUrl: text('photo_url'),
    profileImageKey: text('profile_image_key'),
    profileImageMimeType: varchar('profile_image_mime_type', { length: 32 }),
    profileImageSizeBytes: integer('profile_image_size_bytes'),
    profileImageUpdatedAt: timestamp('profile_image_updated_at', { withTimezone: true }),
    prayerTimes: jsonb('prayer_times').$type<PrayerTimesConfig>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('masjids_lat_lng_idx').on(table.lat, table.lng),
    index('masjids_status_idx').on(table.status),
    index('masjids_city_idx').on(table.city),
  ],
)

export const masjidMembers = pgTable(
  'masjid_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    masjidId: uuid('masjid_id')
      .notNull()
      .references(() => masjids.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 32 }).notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('masjid_members_user_masjid_idx').on(table.userId, table.masjidId)],
)

export const masjidFollows = pgTable(
  'masjid_follows',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    masjidId: uuid('masjid_id')
      .notNull()
      .references(() => masjids.id, { onDelete: 'cascade' }),
    alertEvents: boolean('alert_events').notNull().default(false),
    alertNeeds: boolean('alert_needs').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('masjid_follows_user_masjid_idx').on(table.userId, table.masjidId),
    index('masjid_follows_masjid_idx').on(table.masjidId),
  ],
)

export const masjidInvitations = pgTable(
  'masjid_invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    masjidId: uuid('masjid_id')
      .notNull()
      .references(() => masjids.id, { onDelete: 'cascade' }),
    invitedBy: uuid('invited_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 24 }).notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('masjid_invitations_user_masjid_idx').on(table.userId, table.masjidId),
    index('masjid_invitations_user_status_idx').on(table.userId, table.status),
  ],
)

export const verificationCases = pgTable(
  'verification_cases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    masjidId: uuid('masjid_id')
      .notNull()
      .references(() => masjids.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 32 }).notNull().default('submitted'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    reviewedBy: uuid('reviewed_by').references(() => users.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    callNotes: text('call_notes'),
    rejectionReason: text('rejection_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('verification_cases_status_idx').on(table.status)],
)

export const verificationDocuments = pgTable('verification_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => verificationCases.id, { onDelete: 'cascade' }),
  docType: varchar('doc_type', { length: 64 }).notNull(),
  fileName: varchar('file_name', { length: 255 }).notNull(),
  storageKey: varchar('storage_key', { length: 512 }).notNull(),
  mimeType: varchar('mime_type', { length: 120 }).notNull(),
  sizeBytes: integer('size_bytes').notNull().default(0),
  uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
})

export const paymentMethods = pgTable(
  'payment_methods',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    masjidId: uuid('masjid_id')
      .notNull()
      .references(() => masjids.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 32 }).notNull(),
    label: varchar('label', { length: 160 }).notNull(),
    details: jsonb('details').$type<PaymentMethodDetails>().notNull(),
    status: varchar('status', { length: 32 }).notNull().default('pending'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verifiedBy: uuid('verified_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('payment_methods_masjid_idx').on(table.masjidId)],
)

export const events = pgTable(
  'events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    masjidId: uuid('masjid_id')
      .notNull()
      .references(() => masjids.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 32 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description'),
    imageKey: text('image_key'),
    imageMimeType: varchar('image_mime_type', { length: 32 }),
    imageSizeBytes: integer('image_size_bytes'),
    imageUpdatedAt: timestamp('image_updated_at', { withTimezone: true }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    status: varchar('status', { length: 32 }).notNull().default('active'),
    goalMinor: integer('goal_minor').notNull().default(0),
    currency: varchar('currency', { length: 3 }).notNull().default('INR'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('events_masjid_starts_idx').on(table.masjidId, table.startsAt)],
)

export const fundPrograms = pgTable('fund_programs', {
  id: uuid('id').defaultRandom().primaryKey(),
  eventId: uuid('event_id')
    .notNull()
    .references(() => events.id, { onDelete: 'cascade' }),
  masjidId: uuid('masjid_id')
    .notNull()
    .references(() => masjids.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 200 }).notNull(),
  monthTargetMinor: integer('month_target_minor').notNull(),
  currency: varchar('currency', { length: 3 }).notNull().default('INR'),
  startDate: varchar('start_date', { length: 10 }).notNull(),
  endDate: varchar('end_date', { length: 10 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const fundDays = pgTable(
  'fund_days',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    programId: uuid('program_id')
      .notNull()
      .references(() => fundPrograms.id, { onDelete: 'cascade' }),
    dayNumber: integer('day_number').notNull(),
    date: varchar('date', { length: 10 }).notNull(),
    targetMinor: integer('target_minor').notNull().default(0),
    needMeals: integer('need_meals').notNull().default(0),
    needWater: integer('need_water').notNull().default(0),
    needVolunteers: integer('need_volunteers').notNull().default(0),
  },
  (table) => [uniqueIndex('fund_days_program_day_idx').on(table.programId, table.dayNumber)],
)

export const claims = pgTable(
  'claims',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    fundDayId: uuid('fund_day_id')
      .notNull()
      .references(() => fundDays.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    donorName: varchar('donor_name', { length: 120 }).notNull(),
    kind: varchar('kind', { length: 24 }).notNull(),
    quantity: integer('quantity').notNull().default(0),
    amountMinor: integer('amount_minor').notNull().default(0),
    currency: varchar('currency', { length: 3 }).notNull().default('INR'),
    paymentProvider: varchar('payment_provider', { length: 24 }).notNull().default('direct'),
    paymentRef: varchar('payment_ref', { length: 160 }),
    status: varchar('status', { length: 24 }).notNull().default('pledged'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    confirmedBy: uuid('confirmed_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('claims_fund_day_status_idx').on(table.fundDayId, table.status)],
)

export const eventContributions = pgTable(
  'event_contributions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    donorName: varchar('donor_name', { length: 120 }).notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: varchar('currency', { length: 3 }).notNull().default('INR'),
    paymentMethodId: uuid('payment_method_id').references(() => paymentMethods.id, {
      onDelete: 'set null',
    }),
    paymentMethodLabel: varchar('payment_method_label', { length: 160 }).notNull(),
    paymentRef: varchar('payment_ref', { length: 160 }).notNull(),
    status: varchar('status', { length: 24 }).notNull().default('pending'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewedBy: uuid('reviewed_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('event_contributions_event_status_idx').on(table.eventId, table.status),
    index('event_contributions_created_idx').on(table.createdAt),
  ],
)

export const reports = pgTable(
  'reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    targetType: varchar('target_type', { length: 24 }).notNull(),
    targetId: uuid('target_id').notNull(),
    reporterName: varchar('reporter_name', { length: 120 }).notNull(),
    reason: varchar('reason', { length: 120 }).notNull(),
    details: text('details'),
    status: varchar('status', { length: 24 }).notNull().default('open'),
    resolvedBy: uuid('resolved_by').references(() => users.id),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('reports_status_idx').on(table.status)],
)

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: varchar('actor_email', { length: 255 }).notNull(),
    action: varchar('action', { length: 120 }).notNull(),
    entityType: varchar('entity_type', { length: 64 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    beforeJson: jsonb('before_json'),
    afterJson: jsonb('after_json'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('audit_logs_created_idx').on(table.createdAt)],
)

export const launchgoodFeaturedCampaigns = pgTable(
  'launchgood_featured_campaigns',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    externalId: varchar('external_id', { length: 64 }).notNull().unique(),
    slug: varchar('slug', { length: 160 }).notNull(),
    url: text('url').notNull(),
    name: varchar('name', { length: 240 }).notNull(),
    tagline: text('tagline'),
    status: varchar('status', { length: 40 }).notNull().default('active'),
    categories: jsonb('categories').$type<string[]>().notNull().default([]),
    goalAmountMinor: integer('goal_amount_minor'),
    goalCurrency: varchar('goal_currency', { length: 3 }),
    raisedAmountMinor: integer('raised_amount_minor').notNull().default(0),
    raisedCurrency: varchar('raised_currency', { length: 3 }).notNull().default('USD'),
    donationCount: integer('donation_count').notNull().default(0),
    fundedPercentage: integer('funded_percentage').notNull().default(0),
    daysLeft: integer('days_left'),
    zakatEligible: boolean('zakat_eligible').notNull().default(false),
    zakatVerified: boolean('zakat_verified').notNull().default(false),
    country: varchar('country', { length: 8 }),
    location: varchar('location', { length: 200 }),
    imageUrl: text('image_url'),
    creatorName: varchar('creator_name', { length: 160 }),
    organizationId: varchar('organization_id', { length: 120 }),
    organizationName: varchar('organization_name', { length: 200 }),
    active: boolean('active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    featuredBy: uuid('featured_by').references(() => users.id, { onDelete: 'set null' }),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('lg_featured_active_sort_idx').on(table.active, table.sortOrder)],
)
