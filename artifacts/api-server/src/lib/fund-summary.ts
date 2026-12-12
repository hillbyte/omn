import { eq, inArray, asc, and } from 'drizzle-orm'
import { db, fundPrograms, fundDays, claims, events } from '@workspace/db'
import { todayIsoDate } from './geo'

export interface FundDaySummary {
  id: string
  dayNumber: number
  date: string
  isTonight: boolean
  targetMinor: number
  confirmedMinor: number
  fundedMinor: number
  shortageMinor: number
  needMeals: number
  confirmedMeals: number
  fundedMeals: number
  shortageMeals: number
  needWater: number
  confirmedWater: number
  fundedWater: number
  shortageWater: number
  needVolunteers: number
  confirmedVolunteers: number
  fundedVolunteers: number
  shortageVolunteers: number
  confirmedPct: number
  fundedPct: number
}

export interface ProgramNightStrip {
  programId: string
  eventId: string
  title: string
  currency: string
  monthTargetMinor: number
  startDate: string
  endDate: string
  totalConfirmedMinor: number
  totalFundedMinor: number
  totalShortageMinor: number
  tonight: FundDaySummary | null
  days: FundDaySummary[]
}

export async function getProgramNightStrips(masjidIds: string[]): Promise<Map<string, ProgramNightStrip>> {
  const result = new Map<string, ProgramNightStrip>()
  if (masjidIds.length === 0) return result

  const programs = await db
    .select({ program: fundPrograms })
    .from(fundPrograms)
    .innerJoin(events, eq(fundPrograms.eventId, events.id))
    .where(and(inArray(fundPrograms.masjidId, masjidIds), eq(events.status, 'active')))
    .then((rows) => rows.map((row) => row.program))

  if (programs.length === 0) return result

  const programIds = programs.map((p) => p.id)
  const days = await db
    .select()
    .from(fundDays)
    .where(inArray(fundDays.programId, programIds))
    .orderBy(asc(fundDays.dayNumber))

  const dayIds = days.map((d) => d.id)
  const allClaims =
    dayIds.length > 0
      ? await db.select().from(claims).where(inArray(claims.fundDayId, dayIds))
      : []

  const claimsByDay = new Map<string, typeof allClaims>()
  for (const cl of allClaims) {
    if (cl.status === 'expired' || cl.status === 'cancelled') continue
    const list = claimsByDay.get(cl.fundDayId) ?? []
    list.push(cl)
    claimsByDay.set(cl.fundDayId, list)
  }

  const today = todayIsoDate()

  for (const program of programs) {
    const pDays = days.filter((d) => d.programId === program.id)
    let totalConfirmedMinor = 0
    let totalFundedMinor = 0

    const summaries: FundDaySummary[] = pDays.map((d) => {
      const dayClaims = claimsByDay.get(d.id) ?? []
      let confirmedMinor = 0
      let fundedMinor = 0
      let confirmedMeals = 0
      let fundedMeals = 0
      let confirmedWater = 0
      let fundedWater = 0
      let confirmedVolunteers = 0
      let fundedVolunteers = 0

      for (const cl of dayClaims) {
        const isConfirmed = cl.status === 'confirmed'
        if (cl.kind === 'money') {
          if (isConfirmed) confirmedMinor += cl.amountMinor
          else fundedMinor += cl.amountMinor
        } else if (cl.kind === 'meals') {
          if (isConfirmed) confirmedMeals += cl.quantity
          else fundedMeals += cl.quantity
        } else if (cl.kind === 'water') {
          if (isConfirmed) confirmedWater += cl.quantity
          else fundedWater += cl.quantity
        } else if (cl.kind === 'volunteer') {
          if (isConfirmed) confirmedVolunteers += cl.quantity
          else fundedVolunteers += cl.quantity
        }
      }

      totalConfirmedMinor += confirmedMinor
      totalFundedMinor += fundedMinor

      const target = Math.max(d.targetMinor, 0)
      const shortageMinor = Math.max(0, target - confirmedMinor - fundedMinor)
      const confirmedPct = target > 0 ? Math.min(100, Math.round((confirmedMinor / target) * 100)) : 100
      const fundedPct =
        target > 0
          ? Math.min(100 - confirmedPct, Math.round((fundedMinor / target) * 100))
          : 0

      return {
        id: d.id,
        dayNumber: d.dayNumber,
        date: d.date,
        isTonight: d.date === today,
        targetMinor: target,
        confirmedMinor,
        fundedMinor,
        shortageMinor,
        needMeals: d.needMeals,
        confirmedMeals,
        fundedMeals,
        shortageMeals: Math.max(0, d.needMeals - confirmedMeals - fundedMeals),
        needWater: d.needWater,
        confirmedWater,
        fundedWater,
        shortageWater: Math.max(0, d.needWater - confirmedWater - fundedWater),
        needVolunteers: d.needVolunteers,
        confirmedVolunteers,
        fundedVolunteers,
        shortageVolunteers: Math.max(0, d.needVolunteers - confirmedVolunteers - fundedVolunteers),
        confirmedPct,
        fundedPct,
      }
    })

    const tonight =
      summaries.find((s) => s.isTonight) ??
      summaries.find((s) => s.date >= today) ??
      summaries[0] ??
      null

    result.set(program.masjidId, {
      programId: program.id,
      eventId: program.eventId,
      title: program.title,
      currency: program.currency,
      monthTargetMinor: program.monthTargetMinor,
      startDate: program.startDate,
      endDate: program.endDate,
      totalConfirmedMinor,
      totalFundedMinor,
      totalShortageMinor: Math.max(0, program.monthTargetMinor - totalConfirmedMinor - totalFundedMinor),
      tonight,
      days: summaries,
    })
  }

  return result
}

export async function getProgramByEventId(eventId: string): Promise<ProgramNightStrip | null> {
  const [program] = await db
    .select({ program: fundPrograms })
    .from(fundPrograms)
    .innerJoin(events, eq(fundPrograms.eventId, events.id))
    .where(and(eq(fundPrograms.eventId, eventId), eq(events.status, 'active')))
    .limit(1)
  if (!program) return null
  const map = await getProgramNightStrips([program.program.masjidId])
  return map.get(program.program.masjidId) ?? null
}
