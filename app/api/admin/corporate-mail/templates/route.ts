import { NextRequest } from 'next/server'
import { audit, allowRequest, boundedString, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin } from '@/lib/corporate-mail/server'
import { sanitizeEmailHtml } from '@/lib/corporate-mail/html'

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'templates-read')) return denied(429)
    const { data, error } = await db.from('corporate_mail_templates')
      .select('id,name,subject,html,text_body,sensitive,archived,template_key,is_builtin,created_at,updated_at')
      .order('updated_at', { ascending: false }).limit(200)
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
    if (!await allowRequest(actor.id, request, 'template-write', 30)) return denied(429)
    const input = await readJson(request)
    if (!isObject(input) || !boundedString(input.name, 120, 1) ||
      !boundedString(input.subject, 998, 1) || /[\u0000-\u001f\u007f]/.test(input.subject) ||
      !boundedString(input.html, 100000, 1) ||
      (input.text_body !== undefined && !boundedString(input.text_body, 100000)) ||
      (input.sensitive !== undefined && typeof input.sensitive !== 'boolean')) throw new InputError()
    const { data, error } = await db.from('corporate_mail_templates').insert({
      name: input.name.trim(), subject: input.subject.trim(), html: sanitizeEmailHtml(input.html),
      text_body: input.text_body || '', sensitive: input.sensitive === undefined ? true : input.sensitive,
      created_by: actor.id,
    }).select('id,name,subject,html,text_body,sensitive,archived,template_key,is_builtin,created_at,updated_at').single()
    if (error) throw error
    await audit(actor.id, 'create', 'template', data.id)
    return json({ template: data }, 201)
  } catch (error) { return failure(error) }
}
