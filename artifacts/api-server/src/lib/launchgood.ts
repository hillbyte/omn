import { config } from '../config'

export const ALLOWED_LAUNCHGOOD_READ_SCOPES = ['campaigns:read', 'organizations:read'] as const
export type LaunchGoodReadScope = (typeof ALLOWED_LAUNCHGOOD_READ_SCOPES)[number]

export const LAUNCHGOOD_CATEGORIES = [
  'food-water',
  'mosque-community',
  'education',
  'women',
  'orphans',
  'refugee',
  'emergency-relief',
  'health',
  'creative',
  'qurbani',
  'other',
] as const

export const LAUNCHGOOD_SORTS = [
  'almost_funded',
  'newest',
  'needs_love',
  'ending_soon',
] as const

export interface LaunchGoodMoney {
  amountMinor: number
  currency: string
}

export interface LaunchGoodCampaign {
  id: string
  slug: string
  url: string
  name: string
  tagline: string | null
  status: string
  categories: string[]
  goal: LaunchGoodMoney | null
  raised: LaunchGoodMoney
  donationCount: number
  fundedPercentage: number
  daysLeft: number | null
  zakatEligible: boolean
  zakatVerified: boolean
  country: string | null
  location: string | null
  imageUrl: string | null
  creatorName: string | null
  organization: { id: string; name: string } | null
}

export interface LaunchGoodPaginationMeta {
  limit: number
  offset: number
  hasMore: boolean
  total?: number
  totalIsEstimate?: boolean
}

export interface LaunchGoodRateLimitInfo {
  limit: number | null
  remaining: number | null
  resetSeconds: number | null
  observedAt: string
}

export interface LaunchGoodSearchParams {
  q?: string
  sort?: (typeof LAUNCHGOOD_SORTS)[number]
  categories?: string[]
  countries?: string[]
  zakatVerified?: boolean
  limit?: number
  offset?: number
}

export interface LaunchGoodConnectionStatus {
  configured: boolean
  apiBaseUrl: string
  scopes: LaunchGoodReadScope[]
  tokenCached: boolean
  tokenExpiresAt: string | null
  rateLimit: LaunchGoodRateLimitInfo | null
  lastError: string | null
}

export class LaunchGoodConfigurationError extends Error {
  constructor(message = 'LaunchGood API credentials are not configured on the server.') {
    super(message)
    this.name = 'LaunchGoodConfigurationError'
  }
}

export class LaunchGoodRateLimitError extends Error {
  constructor(
    message: string,
    readonly retryAfterSeconds: number | null,
  ) {
    super(message)
    this.name = 'LaunchGoodRateLimitError'
  }
}

export class LaunchGoodUpstreamError extends Error {
  constructor(
    message: string,
    readonly upstreamStatus: number,
  ) {
    super(message)
    this.name = 'LaunchGoodUpstreamError'
  }
}

export function sanitizeReadOnlyScopes(raw?: string): LaunchGoodReadScope[] {
  if (!raw?.trim()) return ['campaigns:read']
  const requested = raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const allowed = requested.filter((s): s is LaunchGoodReadScope =>
    (ALLOWED_LAUNCHGOOD_READ_SCOPES as readonly string[]).includes(s),
  )
  return allowed.length > 0 ? Array.from(new Set(allowed)) : ['campaigns:read']
}

export function isSafeLaunchGoodUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase()
    return host === 'launchgood.com' || host.endsWith('.launchgood.com')
  } catch {
    return false
  }
}

export function isSafeHttpImageUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:') return null
    return parsed.toString()
  } catch {
    return null
  }
}

function parseIntHeader(value: string | null): number | null {
  if (!value) return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null
}

function parseMoney(raw: unknown, fallbackCurrency = 'USD'): LaunchGoodMoney | null {
  if (!raw || typeof raw !== 'object') return null
  const rec = raw as Record<string, unknown>
  const amount = Number(rec['amountMinor'])
  const currency = typeof rec['currency'] === 'string' ? rec['currency'].toUpperCase() : fallbackCurrency
  if (!Number.isFinite(amount)) return null
  return {
    amountMinor: Math.max(0, Math.trunc(amount)),
    currency: currency.length === 3 ? currency : fallbackCurrency,
  }
}

export function normalizeLaunchGoodCampaign(raw: unknown): LaunchGoodCampaign | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = typeof r['id'] === 'string' || typeof r['id'] === 'number' ? String(r['id']).trim() : ''
  const slug = typeof r['slug'] === 'string' ? r['slug'].trim() : ''
  const name = typeof r['name'] === 'string' ? r['name'].trim() : ''
  const rawUrl = typeof r['url'] === 'string' ? r['url'].trim() : slug ? `https://www.launchgood.com/campaign/${slug}` : ''

  if (!id || !name || !isSafeLaunchGoodUrl(rawUrl)) {
    return null
  }

  const raised = parseMoney(r['raised']) ?? { amountMinor: 0, currency: 'USD' }
  const goal = parseMoney(r['goal'], raised.currency)
  const orgRaw = r['organization']
  const organization =
    orgRaw &&
    typeof orgRaw === 'object' &&
    typeof (orgRaw as Record<string, unknown>)['id'] === 'string' &&
    typeof (orgRaw as Record<string, unknown>)['name'] === 'string'
      ? {
          id: String((orgRaw as Record<string, unknown>)['id']).trim(),
          name: String((orgRaw as Record<string, unknown>)['name']).trim(),
        }
      : null

  const categories = Array.isArray(r['categories'])
    ? r['categories'].filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    : []

  return {
    id,
    slug: slug || id,
    url: rawUrl,
    name,
    tagline: typeof r['tagline'] === 'string' && r['tagline'].trim() ? r['tagline'].trim() : null,
    status: typeof r['status'] === 'string' && r['status'].trim() ? r['status'].trim() : 'active',
    categories,
    goal,
    raised,
    donationCount: Number.isFinite(Number(r['donationCount'])) ? Math.max(0, Math.trunc(Number(r['donationCount']))) : 0,
    fundedPercentage: Number.isFinite(Number(r['fundedPercentage']))
      ? Math.max(0, Math.trunc(Number(r['fundedPercentage'])))
      : 0,
    daysLeft:
      r['daysLeft'] !== null && r['daysLeft'] !== undefined && Number.isFinite(Number(r['daysLeft']))
        ? Math.max(0, Math.trunc(Number(r['daysLeft'])))
        : null,
    zakatEligible: Boolean(r['zakatEligible']),
    zakatVerified: Boolean(r['zakatVerified']),
    country: typeof r['country'] === 'string' && r['country'].trim() ? r['country'].trim().toUpperCase() : null,
    location: typeof r['location'] === 'string' && r['location'].trim() ? r['location'].trim() : null,
    imageUrl: isSafeHttpImageUrl(typeof r['imageUrl'] === 'string' ? r['imageUrl'] : null),
    creatorName: typeof r['creatorName'] === 'string' && r['creatorName'].trim() ? r['creatorName'].trim() : null,
    organization,
  }
}

export interface LaunchGoodClientOptions {
  clientId?: string
  clientSecret?: string
  apiBaseUrl?: string
  scopes?: string
  fetchImpl?: typeof fetch
  now?: () => number
  timeoutMs?: number
}

interface CachedToken {
  accessToken: string
  expiresAtMs: number
}

const TOKEN_REFRESH_BUFFER_MS = 60_000
const DEFAULT_TIMEOUT_MS = 10_000

export function createLaunchGoodClient(options: LaunchGoodClientOptions = {}) {
  const clientId = options.clientId?.trim() || undefined
  const clientSecret = options.clientSecret?.trim() || undefined
  const apiBaseUrl = (options.apiBaseUrl || 'https://api2.launchgood.com').replace(/\/+$/, '')
  const scopes = sanitizeReadOnlyScopes(options.scopes)
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? (() => Date.now())
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

  let cachedToken: CachedToken | null = null
  let inflightToken: Promise<string> | null = null
  let lastRateLimit: LaunchGoodRateLimitInfo | null = null
  let lastError: string | null = null

  function isConfigured(): boolean {
    return Boolean(clientId && clientSecret)
  }

  function recordRateLimit(headers: Headers) {
    const limit = parseIntHeader(headers.get('RateLimit-Limit'))
    const remaining = parseIntHeader(headers.get('RateLimit-Remaining'))
    const resetSeconds = parseIntHeader(headers.get('RateLimit-Reset'))
    if (limit !== null || remaining !== null || resetSeconds !== null) {
      lastRateLimit = {
        limit,
        remaining,
        resetSeconds,
        observedAt: new Date(now()).toISOString(),
      }
    }
  }

  async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      return await fetchImpl(url, { ...init, signal: controller.signal })
    } catch (error) {
      const msg =
        error instanceof Error && error.name === 'AbortError'
          ? 'LaunchGood API request timed out.'
          : 'Could not reach LaunchGood API.'
      lastError = msg
      throw new LaunchGoodUpstreamError(msg, 503)
    } finally {
      clearTimeout(timer)
    }
  }

  async function requestNewToken(): Promise<string> {
    if (!clientId || !clientSecret) {
      throw new LaunchGoodConfigurationError()
    }

    const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64')
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      scope: scopes.join(' '),
    })

    const res = await fetchWithTimeout(`${apiBaseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    })

    if (res.status === 429) {
      const retryAfter = parseIntHeader(res.headers.get('Retry-After'))
      const msg = 'LaunchGood authentication rate limit reached. Wait a moment and retry.'
      lastError = msg
      throw new LaunchGoodRateLimitError(msg, retryAfter)
    }

    if (res.status === 401 || res.status === 403) {
      const msg = 'LaunchGood rejected the configured client credentials or read scopes.'
      lastError = msg
      throw new LaunchGoodUpstreamError(msg, res.status)
    }

    if (!res.ok) {
      const msg = `LaunchGood token service returned HTTP ${res.status}.`
      lastError = msg
      throw new LaunchGoodUpstreamError(msg, res.status)
    }

    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null
    const accessToken = typeof json?.['access_token'] === 'string' ? json['access_token'] : ''
    const expiresInRaw = Number(json?.['expires_in'] ?? 900)
    const expiresInSec = Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? expiresInRaw : 900

    if (!accessToken) {
      const msg = 'LaunchGood token response did not include an access token.'
      lastError = msg
      throw new LaunchGoodUpstreamError(msg, 502)
    }

    cachedToken = {
      accessToken,
      expiresAtMs: now() + expiresInSec * 1000,
    }
    lastError = null
    return accessToken
  }

  async function getAccessToken(forceRefresh = false): Promise<string> {
    if (!isConfigured()) {
      throw new LaunchGoodConfigurationError()
    }
    if (!forceRefresh && cachedToken && cachedToken.expiresAtMs - TOKEN_REFRESH_BUFFER_MS > now()) {
      return cachedToken.accessToken
    }
    if (forceRefresh) {
      cachedToken = null
    }
    if (!inflightToken) {
      inflightToken = requestNewToken().finally(() => {
        inflightToken = null
      })
    }
    return inflightToken
  }

  async function authedGetJson<T>(pathAndQuery: string): Promise<T> {
    const attempt = async (forceRefresh: boolean): Promise<Response> => {
      const token = await getAccessToken(forceRefresh)
      return fetchWithTimeout(`${apiBaseUrl}${pathAndQuery}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      })
    }

    let res = await attempt(false)
    if (res.status === 401) {
      // Token may have expired or been rotated; clear cache and retry once.
      res = await attempt(true)
    }

    recordRateLimit(res.headers)

    if (res.status === 429) {
      const retryAfter = parseIntHeader(res.headers.get('Retry-After'))
      const msg = retryAfter
        ? `LaunchGood rate limit reached. Retry after ${retryAfter} seconds.`
        : 'LaunchGood rate limit reached. Please try again later.'
      lastError = msg
      throw new LaunchGoodRateLimitError(msg, retryAfter)
    }

    if (res.status === 403) {
      const msg = 'LaunchGood token does not hold the required read scope (campaigns:read).'
      lastError = msg
      throw new LaunchGoodUpstreamError(msg, 403)
    }

    if (res.status === 401) {
      const msg = 'LaunchGood rejected the server access token.'
      lastError = msg
      throw new LaunchGoodUpstreamError(msg, 401)
    }

    if (res.status === 404) {
      throw new LaunchGoodUpstreamError('Campaign not found on LaunchGood.', 404)
    }

    if (!res.ok) {
      const msg = `LaunchGood API returned HTTP ${res.status}.`
      lastError = msg
      throw new LaunchGoodUpstreamError(msg, res.status)
    }

    const json = (await res.json().catch(() => null)) as T | null
    if (!json) {
      const msg = 'LaunchGood API returned an unreadable JSON payload.'
      lastError = msg
      throw new LaunchGoodUpstreamError(msg, 502)
    }

    lastError = null
    return json
  }

  async function listCampaigns(params: LaunchGoodSearchParams = {}): Promise<{
    campaigns: LaunchGoodCampaign[]
    meta: LaunchGoodPaginationMeta
    rateLimit: LaunchGoodRateLimitInfo | null
  }> {
    const rawLimit = params.limit ?? 12
    const limit = Math.min(Math.max(Math.trunc(rawLimit), 1), 100)
    const rawOffset = params.offset ?? 0
    const offset = Math.max(Math.trunc(rawOffset), 0)

    if (offset + limit > 9999) {
      throw new LaunchGoodUpstreamError('Pagination offset + limit cannot exceed 9,999.', 400)
    }

    const sp = new URLSearchParams()
    sp.set('limit', String(limit))
    sp.set('offset', String(offset))
    if (params.q?.trim()) sp.set('q', params.q.trim().slice(0, 120))
    if (params.sort) sp.set('sort', params.sort)
    if (params.categories && params.categories.length > 0) {
      sp.set('categories', params.categories.join(','))
    }
    if (params.countries && params.countries.length > 0) {
      sp.set('countries', params.countries.join(','))
    }
    if (params.zakatVerified === true) {
      sp.set('zakatVerified', 'true')
    }

    const payload = await authedGetJson<{
      data?: unknown[]
      meta?: {
        limit?: number
        offset?: number
        hasMore?: boolean
        total?: number
        totalIsEstimate?: boolean
      }
    }>(`/campaigns?${sp.toString()}`)

    const rawItems = Array.isArray(payload.data) ? payload.data : []
    const campaigns = rawItems
      .map(normalizeLaunchGoodCampaign)
      .filter((item): item is LaunchGoodCampaign => item !== null)

    const meta: LaunchGoodPaginationMeta = {
      limit: Number.isFinite(Number(payload.meta?.limit)) ? Number(payload.meta?.limit) : limit,
      offset: Number.isFinite(Number(payload.meta?.offset)) ? Number(payload.meta?.offset) : offset,
      hasMore: Boolean(payload.meta?.hasMore),
      ...(payload.meta?.total !== undefined ? { total: Number(payload.meta.total) } : {}),
      ...(payload.meta?.totalIsEstimate !== undefined
        ? { totalIsEstimate: Boolean(payload.meta.totalIsEstimate) }
        : {}),
    }

    return { campaigns, meta, rateLimit: lastRateLimit }
  }

  async function getCampaign(externalId: string): Promise<{
    campaign: LaunchGoodCampaign
    rateLimit: LaunchGoodRateLimitInfo | null
  }> {
    if (!/^[1-9][0-9]{0,9}$/.test(externalId)) {
      throw new LaunchGoodUpstreamError('Invalid LaunchGood campaign ID format.', 400)
    }

    const payload = await authedGetJson<unknown>(`/campaigns/${encodeURIComponent(externalId)}`)
    const unwrapped =
      payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)
        ? (payload as Record<string, unknown>)['data']
        : payload
    const campaign = normalizeLaunchGoodCampaign(unwrapped)
    if (!campaign) {
      throw new LaunchGoodUpstreamError('LaunchGood campaign response had an unexpected format.', 502)
    }
    return { campaign, rateLimit: lastRateLimit }
  }

  function getConnectionStatus(): LaunchGoodConnectionStatus {
    const validToken = Boolean(cachedToken && cachedToken.expiresAtMs > now())
    return {
      configured: isConfigured(),
      apiBaseUrl,
      scopes,
      tokenCached: validToken,
      tokenExpiresAt: validToken && cachedToken ? new Date(cachedToken.expiresAtMs).toISOString() : null,
      rateLimit: lastRateLimit,
      lastError,
    }
  }

  function clearTokenCache() {
    cachedToken = null
  }

  return {
    isConfigured,
    getAccessToken,
    listCampaigns,
    getCampaign,
    getConnectionStatus,
    clearTokenCache,
  }
}

export type LaunchGoodClient = ReturnType<typeof createLaunchGoodClient>

export const launchGoodClient = createLaunchGoodClient({
  clientId: config.LAUNCHGOOD_CLIENT_ID,
  clientSecret: config.LAUNCHGOOD_CLIENT_SECRET,
  apiBaseUrl: config.LAUNCHGOOD_API_BASE_URL,
  scopes: config.LAUNCHGOOD_SCOPES,
})
