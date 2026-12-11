import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

export interface PaginationMeta {
  total: number
  limit: number
  offset: number
}

export function ok<T>(c: Context, data: T, status: ContentfulStatusCode = 200): Response {
  return c.json({ ok: true as const, data }, status)
}

export function paginated<T>(c: Context, data: T[], meta: PaginationMeta): Response {
  return c.json({ ok: true as const, data, meta }, 200)
}

export function fail(
  c: Context,
  code: string,
  message: string,
  status: ContentfulStatusCode = 400,
  details?: unknown,
): Response {
  return c.json(
    {
      ok: false as const,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    status,
  )
}

export function parsePagination(query: Record<string, string | undefined>): {
  limit: number
  offset: number
} {
  const rawLimit = Number(query['limit'] ?? 20)
  const rawOffset = Number(query['offset'] ?? 0)
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100) : 20
  const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset), 0) : 0
  return { limit, offset }
}
