export type AdminMeeting = {
  id: string
  title: string
  startsAt: string
  durationMinutes: number
  status: 'scheduled' | 'cancelled'
  hostId: string
}

export type AdminReport = {
  summary: { total: number; scheduled: number; cancelled: number }
  items: AdminMeeting[]
}

type Request = <T>(url: string, options?: RequestInit) => Promise<T>

export async function fetchAdminReport(request: Request): Promise<AdminReport> {
  return parseAdminReport(await request<unknown>('/api/meet/admin'))
}

export async function cancelAdminRecord(request: Request, id: string): Promise<void> {
  await request(`/api/meet/admin/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
}

export function parseAdminReport(value: unknown): AdminReport {
  if (!value || typeof value !== 'object') throw new Error('The meeting report was invalid. Please refresh.')
  const report = value as Record<string, unknown>
  if (!report.summary || typeof report.summary !== 'object' || !Array.isArray(report.items)) throw new Error('The meeting report was invalid. Please refresh.')
  const summary = report.summary as Record<string, unknown>
  const items = report.items as unknown[]
  const validItems = items.every(item => {
    if (!item || typeof item !== 'object') return false
    const record = item as Record<string, unknown>
    return typeof record.id === 'string' && typeof record.title === 'string' && typeof record.hostId === 'string'
      && typeof record.startsAt === 'string' && Number.isFinite(Date.parse(record.startsAt))
      && typeof record.durationMinutes === 'number' && Number.isInteger(record.durationMinutes) && record.durationMinutes > 0
      && (record.status === 'scheduled' || record.status === 'cancelled')
  })
  if (!validItems || !Number.isInteger(summary.total) || !Number.isInteger(summary.scheduled) || !Number.isInteger(summary.cancelled)
    || summary.total !== items.length || summary.scheduled !== items.filter(item => (item as AdminMeeting).status === 'scheduled').length
    || summary.cancelled !== items.filter(item => (item as AdminMeeting).status === 'cancelled').length) {
    throw new Error('The meeting report was invalid. Please refresh.')
  }
  return value as AdminReport
}
