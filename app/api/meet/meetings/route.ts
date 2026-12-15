import { NextRequest } from 'next/server'
import { assertNotPast, hashPassword, meetingInput, newRoomId, requestHash, uuidPattern, InputError, publicOrigin } from '@/lib/meet/core'
import { auth, db, error, failure, json, meeting, rate, readJson } from '@/lib/meet/server'

export const runtime = 'nodejs'
const fields = 'id,host_id,title,description,starts_at,duration_minutes,status'

export async function GET(request: NextRequest) {
  try {
    const actor = await auth(request)
    if (!actor) return error('unauthorized', 401)
    if (!db) throw new Error('Unavailable')
    if (!await rate('meet-list-global', 600)) return error('rate_limited', 429)
    const { data, error: dbError } = await db.from('bnm_meetings').select(fields).eq('host_id', actor.id).order('starts_at', { ascending: false }).limit(200)
    if (dbError) throw dbError
    return json({ items: data.map(meeting) })
  } catch (e) { return failure(e) }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await auth(request)
    if (!actor) return error('unauthorized', 401)
    if (!db || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Unavailable')
    if (!await rate('meet-create-global', 120)) return error('rate_limited', 429)
    const key = request.headers.get('idempotency-key')
    if (!key || !uuidPattern.test(key)) throw new InputError('A UUID Idempotency-Key is required')
    publicOrigin(process.env.MEET_PUBLIC_ORIGIN)
    const input = meetingInput(await readJson(request), true)
    const hash = requestHash(input, process.env.SUPABASE_SERVICE_ROLE_KEY)
    const { data: existing, error: lookupError } = await db.from('bnm_meetings').select(`${fields},request_hash`).eq('host_id', actor.id).eq('idempotency_key', key).maybeSingle()
    if (lookupError) throw lookupError
    if (existing) return existing.request_hash === hash ? json({ meeting: meeting(existing) }) : error('idempotency_conflict', 409, 'Idempotency key already used with different data')
    assertNotPast(input.startsAt)
    const { data, error: insertError } = await db.from('bnm_meetings').insert({
      id: newRoomId(), host_id: actor.id, title: input.title, description: input.description,
      starts_at: input.startsAt, duration_minutes: input.durationMinutes, password_hash: input.password === undefined ? null : await hashPassword(input.password),
      idempotency_key: key, request_hash: hash,
    }).select(fields).single()
    if (insertError?.code === '23505') {
      const { data: raced, error: raceError } = await db.from('bnm_meetings').select(`${fields},request_hash`).eq('host_id', actor.id).eq('idempotency_key', key).maybeSingle()
      if (raceError) throw raceError
      if (!raced) throw insertError
      return raced.request_hash === hash ? json({ meeting: meeting(raced) }) : error('idempotency_conflict', 409, 'Idempotency key already used with different data')
    }
    if (insertError) throw insertError
    return json({ meeting: meeting(data) }, 201)
  } catch (e) { return failure(e) }
}
