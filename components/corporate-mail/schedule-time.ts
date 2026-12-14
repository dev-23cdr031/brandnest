const MINUTE_MS = 60_000

export function minimumScheduleLocal(now: number): string {
  const date = new Date(Math.ceil((now + MINUTE_MS) / MINUTE_MS) * MINUTE_MS)
  const twoDigits = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}T${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`
}

export function isValidScheduleTime(value: string, now: number): boolean {
  const timestamp = new Date(value).getTime()
  return Number.isFinite(timestamp) && timestamp >= now + MINUTE_MS
}
