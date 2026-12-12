import { asc, eq, inArray } from 'drizzle-orm'
import { db, claims, eventContributions, events, fundDays, fundPrograms } from '@workspace/db'

export interface EventFundingSummary {
  goalMinor: number
  currency: string
  confirmedMinor: number
  pendingMinor: number
  fundedPercentage: number
}

export async function getEventFundingSummaries(
  eventIds: string[],
): Promise<Map<string, EventFundingSummary>> {
  const summaries = new Map<string, EventFundingSummary>()
  const ids = [...new Set(eventIds)]
  if (ids.length === 0) return summaries

  const eventRows = await db
    .select({ id: events.id, goalMinor: events.goalMinor, currency: events.currency })
    .from(events)
    .where(inArray(events.id, ids))

  for (const event of eventRows) {
    summaries.set(event.id, {
      goalMinor: event.goalMinor,
      currency: event.currency,
      confirmedMinor: 0,
      pendingMinor: 0,
      fundedPercentage: 0,
    })
  }

  const contributions = await db
    .select({
      eventId: eventContributions.eventId,
      amountMinor: eventContributions.amountMinor,
      status: eventContributions.status,
    })
    .from(eventContributions)
    .where(inArray(eventContributions.eventId, ids))

  for (const contribution of contributions) {
    const summary = summaries.get(contribution.eventId)
    if (!summary) continue
    if (contribution.status === 'confirmed') summary.confirmedMinor += contribution.amountMinor
    else if (contribution.status === 'pending') summary.pendingMinor += contribution.amountMinor
  }

  const programs = await db
    .select({ id: fundPrograms.id, eventId: fundPrograms.eventId })
    .from(fundPrograms)
    .where(inArray(fundPrograms.eventId, ids))

  if (programs.length > 0) {
    const programIds = programs.map((program) => program.id)
    const days = await db
      .select({ id: fundDays.id, programId: fundDays.programId })
      .from(fundDays)
      .where(inArray(fundDays.programId, programIds))
      .orderBy(asc(fundDays.dayNumber))

    if (days.length > 0) {
      const dayToEvent = new Map<string, string>()
      const programToEvent = new Map(programs.map((program) => [program.id, program.eventId]))
      for (const day of days) {
        const eventId = programToEvent.get(day.programId)
        if (eventId) dayToEvent.set(day.id, eventId)
      }

      const dayClaims = await db
        .select({
          fundDayId: claims.fundDayId,
          amountMinor: claims.amountMinor,
          kind: claims.kind,
          status: claims.status,
        })
        .from(claims)
        .where(inArray(claims.fundDayId, days.map((day) => day.id)))

      for (const claim of dayClaims) {
        if (claim.kind !== 'money') continue
        const eventId = dayToEvent.get(claim.fundDayId)
        const summary = eventId ? summaries.get(eventId) : undefined
        if (!summary) continue
        if (claim.status === 'confirmed') summary.confirmedMinor += claim.amountMinor
        else if (claim.status === 'paid' || claim.status === 'pledged') {
          summary.pendingMinor += claim.amountMinor
        }
      }
    }
  }

  for (const summary of summaries.values()) {
    summary.fundedPercentage =
      summary.goalMinor > 0
        ? Math.min(100, Math.floor((summary.confirmedMinor / summary.goalMinor) * 100))
        : 0
  }

  return summaries
}
