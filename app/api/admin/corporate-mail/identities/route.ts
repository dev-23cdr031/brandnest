import { NextRequest } from 'next/server'
import { audit, allowRequest, boundedString, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin, validEmail } from '@/lib/corporate-mail/server'

async function verifiedSender(email: string) {
  const key = process.env.RESEND_API_KEY
  if (!key) throw new Error('Resend is unavailable')
  const response = await fetch('https://api.resend.com/domains', {
    headers: { Authorization: `Bearer ${key}` }, cache: 'no-store',
  })
  if (!response.ok) throw new Error('Could not verify sender domain')
  const result = await response.json() as { data?: Array<{ name?: string; status?: string }> }
  const domain = email.split('@')[1]?.toLowerCase()
  return (result.data || []).some(item => item.name?.toLowerCase() === domain && item.status === 'verified')
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'identities-read')) return denied(429)
    const { data, error } = await db.from('corporate_mail_identities')
      .select('id,email,name,verified_at,created_at').order('email').limit(200)
    if (error) throw error
    return json({ items: data || [] })
  } catch (error) { return failure(error) }
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'identity-write', 20)) return denied(429)
    const input = await readJson(request, 2048)
    if (!isObject(input) || !validEmail(input.email) ||
      (input.name !== undefined && !boundedString(input.name, 120))) throw new InputError()
    const email = input.email.trim().toLowerCase()
    if (!await verifiedSender(email)) throw new InputError('Sender domain is not verified by Resend')
    const { data, error } = await db.from('corporate_mail_identities').insert({
      email, name: typeof input.name === 'string' ? input.name.trim() : '',
      verified_at: new Date().toISOString(), created_by: actor.id,
    }).select('id,email,name,verified_at,created_at').single()
    if (error) throw error
    await audit(actor.id, 'create', 'identity', data.id)
    return json({ identity: data }, 201)
  } catch (error) { return failure(error) }
}
