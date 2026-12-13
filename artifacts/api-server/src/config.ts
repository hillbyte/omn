import { z } from 'zod'

const optionalText = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(1).optional(),
)
const optionalUrl = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().url().optional(),
)

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(8).default('omn-dev-session-secret-change-in-prod'),
  ENABLE_DEMO_SEED: z.enum(['true', 'false']).optional(),
  DEMO_ADMIN_LOGIN_ENABLED: z.enum(['true', 'false']).optional(),
  CORS_ORIGINS: z.string().optional(),
  CRON_SECRET: optionalText,
  DOMAIN: optionalUrl,
  S3_ENDPOINT: optionalUrl,
  S3_BUCKET: optionalText,
  S3_REGION: z.string().min(1).default('auto'),
  S3_ACCESS_KEY: optionalText,
  S3_SECRET_KEY: optionalText,
  S3_PUBLIC_URL: optionalUrl,
  RESEND_API_KEY: optionalText,
  EMAIL_FROM: optionalText,
  LAUNCHGOOD_CLIENT_ID: optionalText,
  LAUNCHGOOD_CLIENT_SECRET: optionalText,
  LAUNCHGOOD_API_BASE_URL: z.string().url().default('https://api2.launchgood.com'),
  LAUNCHGOOD_SCOPES: optionalText,
})

export const config = envSchema.parse({
  PORT: process.env['PORT'],
  NODE_ENV: process.env['NODE_ENV'],
  DATABASE_URL: process.env['DATABASE_URL'],
  SESSION_SECRET: process.env['SESSION_SECRET'],
  ENABLE_DEMO_SEED: process.env['ENABLE_DEMO_SEED'],
  DEMO_ADMIN_LOGIN_ENABLED: process.env['DEMO_ADMIN_LOGIN_ENABLED'],
  CORS_ORIGINS: process.env['CORS_ORIGINS'],
  CRON_SECRET: process.env['CRON_SECRET'],
  DOMAIN: process.env['DOMAIN'],
  S3_ENDPOINT: process.env['S3_ENDPOINT'],
  S3_BUCKET: process.env['S3_BUCKET'],
  S3_REGION: process.env['S3_REGION'],
  S3_ACCESS_KEY: process.env['S3_ACCESS_KEY'],
  S3_SECRET_KEY: process.env['S3_SECRET_KEY'],
  S3_PUBLIC_URL: process.env['S3_PUBLIC_URL'],
  RESEND_API_KEY: process.env['RESEND_API_KEY'],
  EMAIL_FROM: process.env['EMAIL_FROM'],
  LAUNCHGOOD_CLIENT_ID: process.env['LAUNCHGOOD_CLIENT_ID'],
  LAUNCHGOOD_CLIENT_SECRET: process.env['LAUNCHGOOD_CLIENT_SECRET'],
  LAUNCHGOOD_API_BASE_URL: process.env['LAUNCHGOOD_API_BASE_URL'],
  LAUNCHGOOD_SCOPES: process.env['LAUNCHGOOD_SCOPES'],
})

if (
  config.NODE_ENV === 'production' &&
  (!process.env['SESSION_SECRET'] || process.env['SESSION_SECRET'].length < 32)
) {
  throw new Error('SESSION_SECRET must be set to a random value of at least 32 characters in production.')
}
