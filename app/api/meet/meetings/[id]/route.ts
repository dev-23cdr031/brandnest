import { NextRequest } from 'next/server'
import { assertNotPast, meetingInput, publicOrigin, roomIdPattern } from '@/lib/meet/core'
import { auth, db, error, failure, json, meeting, rate, readJson } from '@/lib/meet/server'

export const runtime = 'nodejs'
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await auth(request)
    if (!actor) return error('unauthorized', 401)
    if (!db) throw new Error('Unavailable')
    if (!await rate('meet-update-global', 300)) return error('rate_limited', 429)
    publicOrigin(process.env.MEET_PUBLIC_ORIGIN)
    const { id } = await params
    if (!roomIdPattern.test(id)) return error('not_found', 404)
    const input = meetingInput(await readJson(request), false)
    assertNotPast(input.startsAt)
    const { data, error: dbError } = await db.from('bnm_meetings').update({
      title: input.title, description: input.description, starts_at: input.startsAt, duration_minutes: input.durationMinutes, updated_at: new Date().toISOString(),
    }).eq('id', id).eq('host_id', actor.id).eq('status', 'scheduled')
      .select('id,host_id,title,description,starts_at,duration_minutes,status').maybeSingle()
    if (dbError) throw dbError
    if (data) return json({ meeting: meeting(data) })
    const { data: owned, error: lookupError } = await db.from('bnm_meetings').select('id').eq('id', id).eq('host_id', actor.id).maybeSingle()
    if (lookupError) throw lookupError
    return owned ? error('meeting_cancelled', 409, 'Meeting is cancelled') : error('not_found', 404)
  } catch (e) { return failure(e) }
}
