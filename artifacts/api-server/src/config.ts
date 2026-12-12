import { z } from 'zod'

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(8).default('omn-dev-session-secret-change-in-prod'),
  S3_ENDPOINT: z.string().url().optional(),
  S3_BUCKET: z.string().min(1).optional(),
  S3_REGION: z.string().min(1).default('auto'),
  S3_ACCESS_KEY: z.string().min(1).optional(),
  S3_SECRET_KEY: z.string().min(1).optional(),
  S3_PUBLIC_URL: z.string().url().optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(1).optional(),
})

export const config = envSchema.parse({
  PORT: process.env['PORT'],
  NODE_ENV: process.env['NODE_ENV'],
  DATABASE_URL: process.env['DATABASE_URL'],
  SESSION_SECRET: process.env['SESSION_SECRET'],
  S3_ENDPOINT: process.env['S3_ENDPOINT'],
  S3_BUCKET: process.env['S3_BUCKET'],
  S3_REGION: process.env['S3_REGION'],
  S3_ACCESS_KEY: process.env['S3_ACCESS_KEY'],
  S3_SECRET_KEY: process.env['S3_SECRET_KEY'],
  S3_PUBLIC_URL: process.env['S3_PUBLIC_URL'],
  RESEND_API_KEY: process.env['RESEND_API_KEY'],
  EMAIL_FROM: process.env['EMAIL_FROM'],
})

if (
  config.NODE_ENV === 'production' &&
  (!process.env['SESSION_SECRET'] || process.env['SESSION_SECRET'].length < 32)
) {
  throw new Error('SESSION_SECRET must be set to a random value of at least 32 characters in production.')
}
