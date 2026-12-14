import { NextRequest } from 'next/server'
import { audit, allowRequest, boundedString, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'template-write', 30)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const input = await readJson(request, 2048)
    if (!isObject(input) || !boundedString(input.name, 120, 1)) throw new InputError()
    const { data: source, error: sourceError } = await db.from('corporate_mail_templates')
      .select('subject,html,text_body,sensitive').eq('id', id).maybeSingle()
    if (sourceError) throw sourceError
    if (!source) return denied(404)
    const { data, error } = await db.from('corporate_mail_templates').insert({
      ...source, name: input.name.trim(), created_by: actor.id,
    }).select('id,name,subject,html,text_body,sensitive,archived,template_key,is_builtin,created_at,updated_at').single()
    if (error) throw error
    await audit(actor.id, 'duplicate', 'template', data.id, { sourceId: id })
    return json({ template: data }, 201)
  } catch (error) { return failure(error) }
}
