import { NextRequest } from 'next/server'
import { body, cookieOptions, db, denied, failure, hash, InputError, json, object, rateLimit, readToken, safePath, sameOrigin, SESSION_COOKIE, settingsFields, token, uuid, visitor } from '../_shared'

export async function GET(request: NextRequest) {
  try {
    if (!await rateLimit(request, 'settings', 60)) return denied(429)
    if (!db || !await visitor(request)) return denied()
    const { data, error } = await db.from('analytics_settings').select(settingsFields).eq('id', true).single()
    if (error) throw error
    return json({ settings: data })
  } catch (error) { return failure(error) }
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    if (!await rateLimit(request, 'session', 60)) return denied(429)
    if (!db) throw new Error('Unavailable')
    const v = await visitor(request)
    if (!v) return denied()
    const input = await body(request, 8192)
    if (!object(input) || !safePath(input.path) || !object(input.device) || (input.session_id !== undefined && (typeof input.session_id !== 'string' || !uuid.test(input.session_id)))) throw new InputError()
    const { data: settings, error: settingsError } = await db.from('analytics_settings').select(settingsFields).eq('id', true).single()
    if (settingsError) throw settingsError
    if (!settings.enabled || /bot|crawler|spider|headless/i.test(request.headers.get('user-agent') || '')) return new Response(null, { status: 204 })
    const oldSession = readToken(request, SESSION_COOKIE)
    if (oldSession && input.session_id) {
      const { data, error } = await db.from('analytics_sessions').select('id').eq('id', input.session_id).eq('visitor_id', v.id).eq('token_hash', hash(oldSession)).is('ended_at', null).gt('last_active_at', new Date(Date.now() - 30 * 60000).toISOString()).maybeSingle()
      if (error) throw error
      if (data) return json({ session_id: data.id, visitor_id: v.id, settings })
    }
    if (Math.random() >= settings.sample_rate) return new Response(null, { status: 204 })
    const category = ['desktop', 'mobile', 'tablet'].includes(String(input.device.category)) ? input.device.category : 'desktop'
    const browser = ['Edge', 'Opera', 'Firefox', 'Chrome', 'Safari'].includes(String(input.device.browser)) ? input.device.browser : 'Unknown'
    const os = ['iPadOS', 'iOS', 'Android', 'Windows', 'macOS', 'Linux'].includes(String(input.device.os)) ? input.device.os : 'Unknown'
    const device = { category, browser, os }
    let source = 'Direct'
    if (typeof input.referrer === 'string') {
      try {
        const host = new URL(input.referrer).hostname.toLowerCase()
        if (/(^|\.)(google\.com|bing\.com|duckduckgo\.com)$/.test(host)) source = 'Search'
        else if (/(^|\.)(facebook\.com|instagram\.com|linkedin\.com|youtube\.com|x\.com)$/.test(host)) source = 'Social'
        else if (host && host !== request.nextUrl.hostname) source = 'Referral'
      } catch { /* No referrer is stored. */ }
    }
    const secret = token()
    const { data: previous, error: previousError } = await db.from('analytics_sessions').select('id').eq('visitor_id', v.id).limit(1)
    if (previousError) throw previousError
    const { data, error } = await db.from('analytics_sessions').insert({ visitor_id: v.id, token_hash: hash(secret), entry_page: input.path, current_page: input.path, source, device, returning: previous.length > 0 }).select('id').single()
    if (error) throw error
    const response = json({ session_id: data.id, visitor_id: v.id, settings })
    response.cookies.set(SESSION_COOKIE, secret, cookieOptions)
    return response
  } catch (error) { return failure(error) }
}
