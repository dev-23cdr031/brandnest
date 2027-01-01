export type WeeklyPointsData = {
  weekKey: string
  points: Record<string, number>
}

export const COMPETITION_TIME_ZONE = 'Asia/Kolkata'

function toDateKey(d: Date): string {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function competitionDate(now: Date): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPETITION_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)))
}

export function getCompetitionDateKey(now = new Date()): string {
  return toDateKey(competitionDate(now))
}

// Monday of the current competition week in the canonical business timezone.
export function getCurrentWeekKey(now = new Date()): string {
  const monday = competitionDate(now)
  const day = monday.getUTCDay()
  const offset = day === 0 ? -6 : 1 - day
  monday.setUTCDate(monday.getUTCDate() + offset)
  return toDateKey(monday)
}

export function getWeekLabel(weekKey: string): string {
  const [y, m, d] = weekKey.split('-').map(Number)
  const monday = new Date(Date.UTC(y, m - 1, d))
  const sunday = new Date(monday)
  sunday.setUTCDate(monday.getUTCDate() + 6)
  const fmt = (dt: Date) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
    }).format(dt)
  return `${fmt(monday)} – ${fmt(sunday)}, ${monday.getUTCFullYear()}`
}

// Returns this week's points map for a team, or an empty map when the stored
// week doesn't match the current week (i.e. a new week → everything resets).
export function getWeeklyPoints(
  team: { weeklyPoints?: WeeklyPointsData },
  weekKey: string,
): Record<string, number> {
  if (team.weeklyPoints && team.weeklyPoints.weekKey === weekKey) {
    return team.weeklyPoints.points || {}
  }
  return {}
}

// Build a weeklyPoints object from a points map for the given week.
export function buildWeeklyPoints(weekKey: string, points: Record<string, number>): WeeklyPointsData {
  return { weekKey, points }
}
