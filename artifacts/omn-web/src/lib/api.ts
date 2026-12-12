export interface ApiEnvelope<T> {
  ok: true
  data: T
  meta?: { total: number; limit: number; offset: number }
}

export interface ApiErrorEnvelope {
  ok: false
  error: {
    code: string
    message: string
    details?: unknown
  }
}

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ data: T; meta?: { total: number; limit: number; offset: number } }> {
  const headers = new Headers(options.headers)
  if (
    !(typeof FormData !== 'undefined' && options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(`/api${path}`, {
    credentials: 'include',
    ...options,
    headers,
  })

  const json = (await res.json().catch(() => null)) as ApiEnvelope<T> | ApiErrorEnvelope | null

  if (!res.ok || !json || !json.ok) {
    if (json && !json.ok) {
      throw new ApiRequestError(json.error.message, json.error.code, json.error.details)
    }
    throw new ApiRequestError(`Request failed (${res.status})`)
  }

  return { data: json.data, meta: json.meta }
}

export async function apiBlob(path: string): Promise<Blob> {
  const res = await fetch(`/api${path}`, { credentials: 'include' })
  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as ApiErrorEnvelope | null
    throw new Error(json && !json.ok ? json.error.message : `Document request failed (${res.status})`)
  }
  const blob = await res.blob()
  if (!blob.size) throw new Error('The document is empty or unavailable.')
  return blob
}

export function formatMoney(minor: number, currency = 'INR'): string {
  const major = Math.round(minor / 100)
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(major)
  } catch {
    return `${currency} ${major.toLocaleString()}`
  }
}

export function buildUpiUri(upiId: string, payeeName: string, amountMinor: number, note: string): string {
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    cu: 'INR',
    tn: note,
  })
  if (amountMinor > 0) {
    params.set('am', (amountMinor / 100).toFixed(2))
  }
  return `upi://pay?${params.toString()}`
}
