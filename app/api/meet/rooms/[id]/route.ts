import { NextRequest } from 'next/server'
import { roomIdPattern } from '@/lib/meet/core'
import { db, error, failure, json, rate } from '@/lib/meet/server'

export const runtime = 'nodejs'
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!db) throw new Error('Unavailable')
    if (!await rate('meet-room-read-global', 600)) return error('rate_limited', 429)
    const { id } = await params
    if (!roomIdPattern.test(id)) return error('not_found', 404)
    const { data, error: dbError } = await db.from('bnm_meetings').select('title,starts_at,duration_minutes,status,password_hash').eq('id', id).maybeSingle()
    if (dbError) throw dbError
    if (!data) return error('not_found', 404)
    return json({ meeting: { title: data.title, startsAt: data.starts_at, durationMinutes: data.duration_minutes, status: data.status, hasPassword: data.password_hash !== null } })
  } catch (e) { return failure(e) }
}
