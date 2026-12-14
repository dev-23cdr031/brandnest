import { NextRequest } from 'next/server'
import { body, db, denied, failure, hash, InputError, json, object, rateLimit, readToken, sameOrigin, SESSION_COOKIE, uuid, validateEvents, visitor } from '../_shared'

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    if (!await rateLimit(request, 'events', 120)) return denied(429)
    if (!db) throw new Error('Unavailable')
    const v = await visitor(request)
    const secret = readToken(request, SESSION_COOKIE)
    if (!v || !secret) return denied()
    const input = await body(request)
    if (!object(input) || typeof input.session_id !== 'string' || !uuid.test(input.session_id)) throw new InputError()
    const events = validateEvents(input.events)
    const { data: session, error: sessionError } = await db.from('analytics_sessions').select('id').eq('id', input.session_id).eq('visitor_id', v.id).eq('token_hash', hash(secret)).is('ended_at', null).gt('last_active_at', new Date(Date.now() - 30 * 60000).toISOString()).maybeSingle()
    if (sessionError) throw sessionError
    if (!session) return denied(410)
    const { data: settings, error: settingsError } = await db.from('analytics_settings').select('enabled,track_clicks,track_scroll,track_performance').eq('id', true).single()
    if (settingsError) throw settingsError
    if (!settings.enabled) return denied(410)
    const filtered = events.filter(e => (settings.track_clicks || e.type !== 'click') && (settings.track_scroll || !['scroll', 'section'].includes(e.type)) && (settings.track_performance || !['performance', 'error'].includes(e.type)))
    if (!filtered.length) return json({ accepted: 0 })
    const { data, error } = await db.rpc('analytics_ingest', { p_visitor: v.id, p_session: session.id, p_events: filtered, p_confirmed: false })
    if (error) throw error
    return json({ accepted: data })
  } catch (error) { return failure(error) }
}
