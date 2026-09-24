export type WeeklyPointsData = {
  weekKey: string
  points: Record<string, number>
}

function toDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// Monday of the current week — points reset every Monday.
export function getCurrentWeekKey(): string {
  const now = new Date()
  const day = now.getDay() // 0 = Sunday
  const monday = new Date(now)
  const offset = day === 0 ? -6 : 1 - day
  monday.setDate(now.getDate() + offset)
  return toDateKey(monday)
}

export function getWeekLabel(weekKey: string): string {
  const [y, m, d] = weekKey.split('-').map(Number)
  const monday = new Date(y, m - 1, d)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  const fmt = (dt: Date) => dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${fmt(monday)} – ${fmt(sunday)}, ${monday.getFullYear()}`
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
