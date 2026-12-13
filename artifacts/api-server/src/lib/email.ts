import { config } from '../config'

export class EmailConfigurationError extends Error {
  constructor(missing: string[]) {
    super(`Email delivery is not configured. Missing: ${missing.join(', ')}.`)
    this.name = 'EmailConfigurationError'
  }
}

export function escapeEmailHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return entities[char] ?? char
  })
}

export function publicAppUrl(path: string): string {
  if (!config.DOMAIN) throw new EmailConfigurationError(['DOMAIN'])

  const origin = new URL(config.DOMAIN)
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash ||
    (config.NODE_ENV === 'production' && origin.protocol !== 'https:')
  ) {
    throw new EmailConfigurationError(['DOMAIN must be a public HTTPS origin in production'])
  }

  return new URL(path.startsWith('/') ? path : `/${path}`, origin.origin).toString()
}

export async function sendTransactionalEmail(input: {
  to: string
  subject: string
  text: string
  html?: string
}): Promise<void> {
  const missing = [
    !config.RESEND_API_KEY && 'RESEND_API_KEY',
    !config.EMAIL_FROM && 'EMAIL_FROM',
  ].filter((name): name is string => Boolean(name))

  if (missing.length > 0) throw new EmailConfigurationError(missing)

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: config.EMAIL_FROM,
      to: [input.to],
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {}),
    }),
  })

  if (!response.ok) {
    throw new Error(`Resend rejected the email request (HTTP ${response.status}).`)
  }
}
