import { z } from 'zod'

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(8).default('omn-dev-session-secret-change-in-prod'),
})

export const config = envSchema.parse({
  PORT: process.env['PORT'],
  NODE_ENV: process.env['NODE_ENV'],
  DATABASE_URL: process.env['DATABASE_URL'],
  SESSION_SECRET: process.env['SESSION_SECRET'],
})
