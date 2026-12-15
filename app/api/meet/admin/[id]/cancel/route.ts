import { NextRequest } from 'next/server'
import { isAdminEmail } from '@/lib/admin-email'
import { roomIdPattern } from '@/lib/meet/core'
import { adminMeeting, auth, db, error, failure, json, rate } from '@/lib/meet/server'

export const runtime = 'nodejs'
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await auth(request)
    if (!actor) return error('unauthorized', 401)
    if (!isAdminEmail(actor.email)) return error('forbidden', 403)
    if (!db) throw new Error('Unavailable')
    if (!await rate('meet-admin-cancel-global', 120)) return error('rate_limited', 429)
    const { id } = await params
    if (!roomIdPattern.test(id)) return error('not_found', 404)
    const { data, error: dbError } = await db.from('bnm_meetings')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', id).eq('status', 'scheduled')
      .select('id,title,starts_at,duration_minutes,status,host_id').maybeSingle()
    if (dbError) throw dbError
    if (data) return json({ meeting: adminMeeting(data) })
    const { data: existing, error: lookupError } = await db.from('bnm_meetings').select('id').eq('id', id).maybeSingle()
    if (lookupError) throw lookupError
    return existing ? error('meeting_cancelled', 409, 'Meeting is cancelled') : error('not_found', 404)
  } catch (e) { return failure(e) }
}
