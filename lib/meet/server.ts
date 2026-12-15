import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin as db } from '@/lib/supabase-admin'
import { InputError, isObject, publicOrigin } from './core'

export { db }
export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
export const error = (code: string, status: number, message = 'Request not permitted') => json({ error: { code, message } }, status)
export function failure(e: unknown) {
  return e instanceof InputError ? error('invalid_request', 400, e.message || 'Invalid request') : error('service_unavailable', 503, 'Meet service temporarily unavailable')
}
export async function auth(request: NextRequest, optional = false) {
  const header = request.headers.get('authorization')
  if (!header && optional) return null
  const token = /^Bearer ([^\s]+)$/i.exec(header || '')?.[1]
  if (!token) return false
  if (!db) throw new Error('Unavailable')
  const { data, error: authError } = await db.auth.getUser(token)
  if (authError || !data.user) return false
  return data.user
}
export async function readBody(request: NextRequest, requireJson = true): Promise<string> {
  if (requireJson && !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) throw new InputError('Expected JSON')
  const reader = request.body?.getReader()
  if (!reader) throw new InputError('Missing body')
  const chunks: Uint8Array[] = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > 8192) { await reader.cancel(); throw new InputError('Body too large') }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}
export async function readJson(request: NextRequest): Promise<unknown> {
  try { return JSON.parse(await readBody(request)) } catch (e) { if (e instanceof InputError) throw e; throw new InputError('Invalid JSON') }
}
export async function rate(bucket: string, limit: number) {
  if (!db) throw new Error('Unavailable')
  const { data, error: rateError } = await db.rpc('bnm_allow_request', { p_bucket: bucket, p_limit: limit, p_window_seconds: 60 })
  if (rateError) throw rateError
  return data === true
}
export function meeting(row: Record<string, unknown>) {
  return {
    id: row.id, title: row.title, description: row.description, startsAt: row.starts_at,
    durationMinutes: row.duration_minutes, status: row.status,
    inviteUrl: `${publicOrigin(process.env.MEET_PUBLIC_ORIGIN)}/meet/${row.id}`, hostId: row.host_id,
  }
}
export function adminMeeting(row: Record<string, unknown>) {
  return {
    id: row.id, title: row.title, startsAt: row.starts_at,
    durationMinutes: row.duration_minutes, status: row.status, hostId: row.host_id,
  }
}
export function joinInput(value: unknown) {
  if (!isObject(value) || Object.keys(value).some(key => !['displayName', 'password'].includes(key)) ||
      typeof value.displayName !== 'string' || !value.displayName.trim() || value.displayName.length > 100 ||
      /[\u0000-\u001f\u007f]/.test(value.displayName) ||
      (value.password !== undefined && (typeof value.password !== 'string' || Buffer.byteLength(value.password) > 256))) throw new InputError('Invalid join request')
}
