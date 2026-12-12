import { config } from '../config'

export class EmailConfigurationError extends Error {
  constructor(missing: string[]) {
    super(`Email delivery is not configured. Missing: ${missing.join(', ')}.`)
    this.name = 'EmailConfigurationError'
  }
}

export async function sendTransactionalEmail(input: {
  to: string
  subject: string
  text: string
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
    }),
  })

  if (!response.ok) {
    throw new Error(`Resend rejected the email request (HTTP ${response.status}).`)
  }
}
