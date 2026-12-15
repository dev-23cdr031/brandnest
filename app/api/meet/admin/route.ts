import { NextRequest } from 'next/server'
import { isAdminEmail } from '@/lib/admin-email'
import { adminMeeting, auth, db, error, failure, json, rate } from '@/lib/meet/server'

export const runtime = 'nodejs'
const fields = 'id,title,starts_at,duration_minutes,status,host_id'

export async function GET(request: NextRequest) {
  try {
    const actor = await auth(request)
    if (!actor) return error('unauthorized', 401)
    if (!isAdminEmail(actor.email)) return error('forbidden', 403)
    if (!db) throw new Error('Unavailable')
    if (!await rate('meet-admin-report-global', 60)) return error('rate_limited', 429)
    const items: ReturnType<typeof adminMeeting>[] = []
    let cursor = ''
    for (;;) {
      let query = db.from('bnm_meetings').select(fields).order('id').limit(500)
      if (cursor) query = query.gt('id', cursor)
      const { data, error: dbError } = await query
      if (dbError) throw dbError
      if (items.length + data.length > 10000) throw new Error('Report too large')
      items.push(...data.map(adminMeeting))
      if (data.length === 0) break
      cursor = data[data.length - 1].id
    }
    const scheduled = items.filter(item => item.status === 'scheduled').length
    const cancelled = items.filter(item => item.status === 'cancelled').length
    return json({ summary: { total: items.length, scheduled, cancelled }, items })
  } catch (e) { return failure(e) }
}
