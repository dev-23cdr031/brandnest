import { NextRequest } from 'next/server'
import { publicOrigin, roomIdPattern } from '@/lib/meet/core'
import { auth, db, error, failure, json, meeting, rate } from '@/lib/meet/server'

export const runtime = 'nodejs'
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await auth(request)
    if (!actor) return error('unauthorized', 401)
    if (!db) throw new Error('Unavailable')
    if (!await rate('meet-cancel-global', 300)) return error('rate_limited', 429)
    publicOrigin(process.env.MEET_PUBLIC_ORIGIN)
    const { id } = await params
    if (!roomIdPattern.test(id)) return error('not_found', 404)
    const { data, error: dbError } = await db.from('bnm_meetings').update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', id).eq('host_id', actor.id)
      .select('id,host_id,title,description,starts_at,duration_minutes,status').maybeSingle()
    if (dbError) throw dbError
    return data ? json({ meeting: meeting(data) }) : error('not_found', 404)
  } catch (e) { return failure(e) }
}
