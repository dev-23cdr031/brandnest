import { NextRequest } from 'next/server'
import { audit, allowRequest, boundedString, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin } from '@/lib/corporate-mail/server'
import { sanitizeEmailHtml } from '@/lib/corporate-mail/html'

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'signatures-read')) return denied(429)
    const { data, error } = await db.from('corporate_mail_signatures')
      .select('id,name,html,text_body,created_at,updated_at').order('updated_at', { ascending: false }).limit(200)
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
    if (!await allowRequest(actor.id, request, 'signature-write', 30)) return denied(429)
    const input = await readJson(request, 24000)
    if (!isObject(input) || !boundedString(input.name, 120, 1) ||
      !boundedString(input.html, 10000, 1) || (input.text_body !== undefined && !boundedString(input.text_body, 10000))) throw new InputError()
    const { data, error } = await db.from('corporate_mail_signatures').insert({
      name: input.name.trim(), html: sanitizeEmailHtml(input.html), text_body: input.text_body || '', created_by: actor.id,
    }).select('id,name,html,text_body,created_at,updated_at').single()
    if (error) throw error
    await audit(actor.id, 'create', 'signature', data.id)
    return json({ signature: data }, 201)
  } catch (error) { return failure(error) }
}
