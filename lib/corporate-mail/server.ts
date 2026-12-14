import 'server-only'
import { createHmac } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { isAdminEmail } from '@/lib/roles'

export const db = supabaseAdmin
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export class InputError extends Error {}

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
export const failure = (error: unknown) => json({
  error: {
    code: error instanceof InputError ? 'invalid_request' : 'service_unavailable',
    message: error instanceof InputError ? error.message || 'Invalid request' : 'Corporate mail service temporarily unavailable',
  },
}, error instanceof InputError ? 400 : 503)
export const denied = (status = 403) => json({
  error: { code: status === 401 ? 'unauthorized' : status === 404 ? 'not_found' : status === 429 ? 'rate_limited' : 'forbidden', message: 'Request not permitted' },
}, status)

export type AdminActor = { id: string; email: string }

export async function requireAdmin(request: NextRequest): Promise<AdminActor | null> {
  const token = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') || '')?.[1]
  if (!token || !db) return null
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user?.email || !isAdminEmail(data.user.email)) return null
  return { id: data.user.id, email: data.user.email.trim().toLowerCase() }
}

export function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (!origin || request.headers.get('sec-fetch-site') === 'cross-site') return false
  try {
    const parsed = new URL(origin)
    return parsed.host === request.headers.get('host') && (parsed.protocol === 'https:' || parsed.protocol === 'http:')
  } catch { return false }
}

export async function readJson(request: NextRequest, maxBytes = 120_000): Promise<unknown> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new InputError()
  const reader = request.body?.getReader()
  if (!reader) throw new InputError()
  let length = 0
  const chunks: Uint8Array[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > maxBytes) { await reader.cancel(); throw new InputError('Request is too large') }
    chunks.push(value)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { throw new InputError() }
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
export const boundedString = (value: unknown, max: number, min = 0): value is string =>
  typeof value === 'string' && value.length >= min && value.length <= max
export const validEmail = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 254 &&
  /^[^\s@<>(),;:"[\]]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value)

export type MailRecipient = { email: string; name?: string }
export function recipients(value: unknown, max: number): MailRecipient[] {
  if (!Array.isArray(value) || value.length > max) throw new InputError('Invalid recipients')
  const seen = new Set<string>()
  return value.map(item => {
    if (!isObject(item) || !validEmail(item.email) ||
      (item.name !== undefined && (!boundedString(item.name, 120) || /[\u0000-\u001f\u007f]/.test(item.name)))) {
      throw new InputError('Invalid recipient')
    }
    const email = item.email.trim().toLowerCase()
    if (seen.has(email)) throw new InputError('Duplicate recipients are not allowed')
    seen.add(email)
    return { email, ...(typeof item.name === 'string' && item.name ? { name: item.name.trim() } : {}) }
  })
}

export async function allowRequest(actorId: string, request: NextRequest, action: string, limit = 120) {
  if (!db || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Unavailable')
  const address = process.env.VERCEL === '1' ? request.headers.get('x-real-ip') || 'unknown' : 'unknown'
  const key = createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY)
    .update(`corporate-mail:${actorId}:${action}:${address}`).digest('hex')
  const { data, error } = await db.rpc('corporate_mail_allow_request', {
    p_bucket: key, p_limit: limit, p_window_seconds: 60,
  })
  if (error) throw error
  return data === true
}

export async function audit(actorId: string, action: string, entity: string, entityId: string | null, metadata: Record<string, string | number | boolean> = {}) {
  if (!db) throw new Error('Unavailable')
  const { error } = await db.from('corporate_mail_audit').insert({
    actor_id: actorId, action, entity, entity_id: entityId, metadata,
  })
  if (error) throw error
}

export function parseLimit(value: string | null) {
  const limit = value === null ? 25 : Number(value)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new InputError('limit must be between 1 and 100')
  return limit
}

export function parseCursor(value: string | null) {
  if (!value) return 0
  if (!/^(0|[1-9]\d{0,7})$/.test(value)) throw new InputError('Invalid cursor')
  return Number(value)
}

export function explicitConfirmation(value: unknown) {
  if (!isObject(value) || value.decisionAuthorized !== true || value.contentAccurate !== true) {
    throw new InputError('Confirm decision authority and content accuracy before sending')
  }
}
