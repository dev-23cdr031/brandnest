import { NextRequest } from 'next/server'
import { admin, body, db, denied, failure, InputError, json, object, rateLimit, sameOrigin, settingsFields, uuid } from '@/app/api/analytics/_shared'

const sessionFields = 'id,visitor_id,started_at,last_active_at,ended_at,entry_page,current_page,duration_seconds,active_seconds,page_count,source,device,authenticated,returning,converted,score,status'
const conversionNames = new Set(['contact_submitted', 'application_submitted', 'order_submitted', 'service_enquiry', 'signup_success', 'login_success', 'whatsapp_click', 'phone_click', 'email_click'])

async function authorize(request: NextRequest) {
  if (!await admin(request)) return denied(403)
  if (!await rateLimit(request, 'admin', 240)) return denied(429)
  return null
}

function pageNumber(value: string | null) {
  if (value === null) return 1
  if (!/^[1-9]\d{0,3}$/.test(value)) throw new InputError()
  return Number(value)
}

function date(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InputError()
  const parsed = new Date(`${value}T00:00:00.000Z`)
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new InputError()
  return parsed
}

function filters(params: URLSearchParams) {
  const from = date(params.get('from'))
  const to = date(params.get('to'))
  if (to.getTime() < from.getTime() || to.getTime() - from.getTime() > 89 * 86400000) throw new InputError()
  const result: Record<string, string | number> = { from: from.toISOString(), to: new Date(to.getTime() + 86400000).toISOString(), page: pageNumber(params.get('page')) }
  const options: Record<string, string[]> = {
    device: ['desktop', 'mobile', 'tablet'], returning: ['true', 'false'], authenticated: ['true', 'false'],
    converted: ['true', 'false'], live: ['true', 'false'], engagement: ['low', 'medium', 'high', 'potential', 'converted'],
    sort: ['recent', 'oldest', 'engagement', 'pages'],
  }
  for (const key of ['device', 'returning', 'authenticated', 'converted', 'live', 'engagement', 'sort', 'browser', 'source', 'path', 'search']) {
    const value = params.get(key) || ''
    if (value.length > 128 || (value && options[key] && !options[key].includes(value))) throw new InputError()
    if (value) result[key] = value
  }
  return result
}

export async function GET(request: NextRequest) {
  try {
    const deniedResponse = await authorize(request)
    if (deniedResponse) return deniedResponse
    if (!db) throw new Error('Unavailable')
    const params = request.nextUrl.searchParams
    const view = params.get('view')
    if (view === 'settings') {
      const { data, error } = await db.from('analytics_settings').select(settingsFields).eq('id', true).single()
      if (error) throw error
      return json(data)
    }
    if (view === 'report') {
      const { data, error } = await db.rpc('analytics_report', { p_filters: filters(params) })
      if (error) throw error
      return json(data)
    }
    if (view === 'timeline') {
      const id = params.get('session')
      if (!id || !uuid.test(id)) throw new InputError()
      const page = pageNumber(params.get('page'))
      const { data: session, error } = await db.from('analytics_sessions').select(sessionFields).eq('id', id).maybeSingle()
      if (error) throw error
      if (!session) return denied(404)
      const [visitorResult, sessionsResult, eventsResult] = await Promise.all([
        db.from('analytics_visitors').select('id,first_seen,last_seen').eq('id', session.visitor_id).single(),
        db.from('analytics_sessions').select(sessionFields).eq('visitor_id', session.visitor_id).order('started_at', { ascending: false }).limit(100),
        db.from('analytics_events').select('id,type,at,path,page_id,data', { count: 'exact' }).eq('session_id', id).order('at').range((page - 1) * 100, page * 100 - 1),
      ])
      if (visitorResult.error || sessionsResult.error || eventsResult.error) throw new Error('Query failed')
      return json({ session, visitor: visitorResult.data, sessions: sessionsResult.data, events: eventsResult.data, total: eventsResult.count })
    }
    throw new InputError()
  } catch (error) { return failure(error) }
}

export async function PATCH(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const deniedResponse = await authorize(request)
    if (deniedResponse) return deniedResponse
    if (!db || request.nextUrl.searchParams.get('view') !== 'settings') throw new InputError()
    const input = await body(request, 4096)
    if (!object(input)) throw new InputError()
    for (const key of ['enabled', 'track_clicks', 'track_scroll', 'track_performance']) if (typeof input[key] !== 'boolean') throw new InputError()
    if (typeof input.sample_rate !== 'number' || !Number.isFinite(input.sample_rate) || input.sample_rate < 0 || input.sample_rate > 1 ||
      typeof input.heartbeat_seconds !== 'number' || !Number.isInteger(input.heartbeat_seconds) || input.heartbeat_seconds < 15 || input.heartbeat_seconds > 120 ||
      typeof input.retention_days !== 'number' || !Number.isInteger(input.retention_days) || input.retention_days < 1 || input.retention_days > 90 ||
      !Array.isArray(input.conversions) || input.conversions.length > conversionNames.size || input.conversions.some(v => typeof v !== 'string' || !conversionNames.has(v))) throw new InputError()
    const update = Object.fromEntries([...settingsFields.split(',').map(key => [key, input[key]]), ['updated_at', new Date().toISOString()]])
    const { data, error } = await db.from('analytics_settings').update(update).eq('id', true).select(settingsFields).single()
    if (error) throw error
    return json(data)
  } catch (error) { return failure(error) }
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const deniedResponse = await authorize(request)
    if (deniedResponse) return deniedResponse
    if (!db || request.nextUrl.searchParams.get('view') !== 'settings') throw new InputError()
    const input = await body(request, 1024)
    if (!object(input) || input.action !== 'maintenance') throw new InputError()
    const { data, error } = await db.rpc('analytics_maintenance')
    if (error) throw error
    return json(data)
  } catch (error) { return failure(error) }
}

export async function DELETE(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const deniedResponse = await authorize(request)
    if (deniedResponse) return deniedResponse
    if (!db || request.nextUrl.searchParams.get('view') !== 'settings') throw new InputError()
    const input = await body(request, 1024)
    if (!object(input) || typeof input.visitor_id !== 'string' || !uuid.test(input.visitor_id)) throw new InputError()
    const { error } = await db.from('analytics_visitors').delete().eq('id', input.visitor_id)
    if (error) throw error
    return json({ deleted: true })
  } catch (error) { return failure(error) }
}
