interface NominatimReverseResponse {
  address?: {
    country?: string
  }
}

interface CachedCountry {
  country: string
  expiresAt: number
}

const COUNTRY_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const NOMINATIM_MIN_INTERVAL_MS = 1100
const NOMINATIM_TIMEOUT_MS = 8000
const MAX_PENDING_LOOKUPS = 20

const countryCache = new Map<string, CachedCountry>()
const inFlightLookups = new Map<string, Promise<string>>()
let requestQueue: Promise<void> = Promise.resolve()
let lastRequestAt = 0
let pendingLookupCount = 0

function locationCacheKey(lat: number, lng: number): string {
  return `${lat.toFixed(3)},${lng.toFixed(3)}`
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchCountryFromNominatim(lat: number, lng: number): Promise<string> {
  const url = new URL('https://nominatim.openstreetmap.org/reverse')
  url.searchParams.set('lat', String(lat))
  url.searchParams.set('lon', String(lng))
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('zoom', '3')
  url.searchParams.set('addressdetails', '1')

  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'Accept-Language': 'en',
      'User-Agent': 'OpenMasjidNetwork/1.0',
    },
    signal: AbortSignal.timeout(NOMINATIM_TIMEOUT_MS),
  })
  if (!response.ok) {
    throw new Error(`Nominatim returned HTTP ${response.status}.`)
  }

  const result = (await response.json()) as NominatimReverseResponse
  const country = result.address?.country?.trim()
  if (!country) {
    throw new Error('Nominatim did not return a country.')
  }
  return country
}

function queueCountryLookup(lat: number, lng: number): Promise<string> {
  const request = requestQueue.then(async () => {
    const waitMs = Math.max(0, NOMINATIM_MIN_INTERVAL_MS - (Date.now() - lastRequestAt))
    if (waitMs > 0) await wait(waitMs)
    lastRequestAt = Date.now()
    return fetchCountryFromNominatim(lat, lng)
  })

  requestQueue = request.then(
    () => undefined,
    () => undefined,
  )
  return request
}

export async function lookupCountryFromCoordinates(lat: number, lng: number): Promise<string> {
  const key = locationCacheKey(lat, lng)
  const cached = countryCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.country
  if (cached) countryCache.delete(key)

  const inFlight = inFlightLookups.get(key)
  if (inFlight) return inFlight
  if (pendingLookupCount >= MAX_PENDING_LOOKUPS) {
    throw new Error('Country lookup queue is busy.')
  }

  pendingLookupCount += 1
  const lookup = queueCountryLookup(lat, lng)
  inFlightLookups.set(key, lookup)
  try {
    const country = await lookup
    countryCache.set(key, { country, expiresAt: Date.now() + COUNTRY_CACHE_TTL_MS })
    if (countryCache.size > 500) {
      const oldestKey = countryCache.keys().next().value
      if (oldestKey) countryCache.delete(oldestKey)
    }
    return country
  } finally {
    pendingLookupCount -= 1
    inFlightLookups.delete(key)
  }
}
