import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { getRole, isAdminEmail } from '@/lib/roles'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { InputError } from './core'

export { InputError }

export const db = supabaseAdmin
export type ReportActor = { id: string; email: string; isAdmin: boolean }

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  })

export const error = (code: string, status: number, message = 'Request not permitted') =>
  json({ error: { code, message } }, status)

export function failure(cause: unknown) {
  if (cause instanceof InputError) return error('invalid_request', 400, cause.message)
  return error('service_unavailable', 503, 'Employee reports are temporarily unavailable.')
}

export async function authenticate(request: NextRequest): Promise<ReportActor | null> {
  const token = /^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization') || '')?.[1]
  if (!token) return null
  if (!db) throw new Error('Unavailable')
  const { data, error: authError } = await db.auth.getUser(token)
  const email = data.user?.email?.trim().toLowerCase()
  if (authError || !data.user?.id || !email || getRole(email) === 'customer') return null
  return { id: data.user.id, email, isAdmin: isAdminEmail(email) }
}

export async function readJson(request: NextRequest): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    throw new InputError('Expected JSON.')
  }
  const reader = request.body?.getReader()
  if (!reader) throw new InputError('Missing request body.')
  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > 24 * 1024) {
      await reader.cancel()
      throw new InputError('Request is too large.')
    }
    chunks.push(value)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  } catch {
    throw new InputError('Invalid JSON.')
  }
}

export function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (!origin || !host || request.headers.get('sec-fetch-site') === 'cross-site') return false
  try {
    const parsed = new URL(origin)
    return parsed.host.toLowerCase() === host.toLowerCase() &&
      parsed.origin === new URL(request.url).origin &&
      (parsed.protocol === 'https:' || parsed.protocol === 'http:')
  } catch {
    return false
  }
}

export async function allowRequest(actorId: string, action: string, limit: number, seconds: number) {
  if (!db) throw new Error('Unavailable')
  const { data, error: rateError } = await db.rpc('bnm_allow_request', {
    p_bucket: `employee-report:${actorId}:${action}`,
    p_limit: limit,
    p_window_seconds: seconds,
  })
  if (rateError) throw rateError
  return data === true
}
