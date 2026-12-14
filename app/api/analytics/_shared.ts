import 'server-only'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { isAdminEmail } from '@/lib/roles'
import { services } from '@/lib/services'
import { EVENT_TYPES } from '@/lib/analytics/types'

export const db = supabaseAdmin
export const VISITOR_COOKIE = 'bn_analytics_consent'
export const SESSION_COOKIE = 'bn_analytics_session'
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const tokenPattern = /^[a-f0-9]{64}$/
const paths = new Set(['/', '/about', '/team', '/services', '/products', '/contact', '/careers', '/login', '/signup', '/hackathon-winners', '/privacy-policy', '/cookie-policy', '/terms-of-service', ...services.map(s => `/services/${s.slug}`)])
export const safePath = (value: unknown): value is string => typeof value === 'string' && paths.has(value)
export const token = () => randomBytes(32).toString('hex')
export const hash = (value: string) => createHash('sha256').update(value).digest('hex')
export const readToken = (request: NextRequest, name: string) => {
  const value = request.cookies.get(name)?.value || ''
  return tokenPattern.test(value) ? value : null
}
export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/', maxAge: 90 * 86400 }
export const settingsFields = 'enabled,sample_rate,heartbeat_seconds,retention_days,track_clicks,track_scroll,track_performance,conversions'

export function privacyBlocked(request: NextRequest) {
  return request.headers.get('sec-gpc') === '1' || request.headers.get('dnt') === '1'
}

export function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (!origin || request.headers.get('sec-fetch-site') === 'cross-site') return false
  try { return new URL(origin).host === request.headers.get('host') && ['http:', 'https:'].includes(new URL(origin).protocol) } catch { return false }
}

export async function body(request: NextRequest, limit = 48_000): Promise<unknown> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new InputError()
  const reader = request.body?.getReader()
  if (!reader) throw new InputError()
  let length = 0
  const chunks: Uint8Array[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > limit) { await reader.cancel(); throw new InputError() }
    chunks.push(value)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { throw new InputError() }
}
export class InputError extends Error {}
export const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export const failure = (error: unknown) => NextResponse.json({ error: error instanceof InputError ? 'Invalid request' : 'Analytics temporarily unavailable' }, { status: error instanceof InputError ? 400 : 503, headers: { 'Cache-Control': 'no-store' } })
export const denied = (status = 403) => NextResponse.json({ error: 'Request not permitted' }, { status, headers: { 'Cache-Control': 'no-store' } })
export const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })

export async function rateLimit(request: NextRequest, bucket: string, limit: number) {
  if (!db || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Unavailable')
  // Only platform-provided client addresses are used; otherwise share a conservative global bucket.
  const address = process.env.VERCEL === '1' ? request.headers.get('x-real-ip') || 'unknown' : 'unknown'
  const key = createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY).update(`${bucket}:${address}`).digest('hex')
  const { data, error } = await db.rpc('analytics_rate_limit', { p_key: key, p_limit: limit })
  if (error) throw error
  return data === true
}

export async function admin(request: NextRequest) {
  if (!db) throw new Error('Unavailable')
  const match = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') || '')
  if (!match) return false
  const { data, error } = await db.auth.getUser(match[1])
  return !error && !!data.user && isAdminEmail(data.user.email)
}

export async function visitor(request: NextRequest) {
  const value = readToken(request, VISITOR_COOKIE)
  if (!db || !value || privacyBlocked(request)) return null
  const { data, error } = await db.from('analytics_visitors').select('id,last_seen').eq('token_hash', hash(value)).eq('consented', true).maybeSingle()
  if (error) throw error
  if (!data || Date.parse(data.last_seen) < Date.now() - 90 * 86400000) return null
  return data
}

const numeric: Record<string, [number, number]> = {
  active_seconds: [0, 300], duration_seconds: [0, 300], depth: [0, 100], milestone: [0, 100],
  speed: [0, 100000], scroll_seconds: [0, 300], visible_seconds: [0, 300],
  x: [0, 1], y: [0, 1], element_x: [0, 1], element_y: [0, 1],
  viewport_width: [0, 20000], viewport_height: [0, 20000], document_height: [0, 1000000],
  lcp: [0, 300000], inp: [0, 300000], cls: [0, 100], load_ms: [0, 300000],
}
const allowedNames = new Set(['contact_submitted', 'application_submitted', 'order_submitted', 'service_enquiry', 'signup_success', 'login_success', 'whatsapp_click', 'phone_click', 'email_click'])
const categorical: Record<string, RegExp> = {
  section: /^section-\d{1,5}$/, element: /^(a|button|img|article|div|span|svg|path|p|h[1-6])-\d{1,5}$/,
  form: /^(form-\d{1,5}|contact-wizard|contact|application|order|login|signup)$/, field: /^field-\d{1,5}$/, tag: /^(a|button|img|article|div|span|svg|path|p|h[1-6])$/,
  kind: /^(menu|button|link|image|card|dead|social|rage|repeated)$/, direction: /^(up|down)$/,
  status: /^(active|idle)$/, category: /^(required|type|pattern|length|validation|server|runtime|resource|unhandled_rejection)$/,
}

export function validateEvents(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 40) throw new InputError()
  return value.map(event => {
    if (!object(event) || typeof event.id !== 'string' || !uuid.test(event.id) || typeof event.page_id !== 'string' || !uuid.test(event.page_id) || typeof event.type !== 'string' || !(EVENT_TYPES as readonly string[]).includes(event.type) || !safePath(event.path) || typeof event.at !== 'string' || !object(event.data)) throw new InputError()
    const time = Date.parse(event.at)
    if (!Number.isFinite(time) || time > Date.now() + 60000 || time < Date.now() - 86400000) throw new InputError()
    const data: Record<string, string | number> = {}
    for (const [key, val] of Object.entries(event.data)) {
      if (Object.prototype.hasOwnProperty.call(numeric, key)) {
        const [min, max] = numeric[key]
        if (typeof val !== 'number' || !Number.isFinite(val) || val < min || val > max || (key === 'milestone' && !Number.isInteger(val))) throw new InputError()
        data[key] = val
      } else if (key === 'name') {
        if (typeof val !== 'string' || !allowedNames.has(val)) throw new InputError()
        data[key] = val
      } else if (Object.prototype.hasOwnProperty.call(categorical, key)) {
        // Unknown labels are discarded rather than persisting arbitrary user-provided text.
        if (typeof val === 'string' && categorical[key].test(val)) data[key] = val
      }
    }
    if (event.type === 'conversion' && !data.name) throw new InputError()
    return { id: event.id, page_id: event.page_id, type: event.type, path: event.path, at: new Date(time).toISOString(), data }
  })
}
