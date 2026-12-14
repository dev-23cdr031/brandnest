import { NextRequest } from 'next/server'
import { audit, allowRequest, boundedString, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'
import { sanitizeEmailHtml } from '@/lib/corporate-mail/html'

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'template-write', 30)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const input = await readJson(request)
    if (!isObject(input)) throw new InputError()
    const update: Record<string, unknown> = {}
    for (const key of ['name', 'subject', 'html', 'text_body']) {
      if (input[key] === undefined) continue
      const max = key === 'name' ? 120 : key === 'subject' ? 998 : 100000
      if (!boundedString(input[key], max, key === 'text_body' ? 0 : 1)) throw new InputError()
      if (key === 'subject' && /[\u0000-\u001f\u007f]/.test(input.subject as string)) throw new InputError()
      update[key] = key === 'name' || key === 'subject' ? (input[key] as string).trim()
        : key === 'html' ? sanitizeEmailHtml(input[key] as string) : input[key]
    }
    if (input.sensitive !== undefined) {
      if (typeof input.sensitive !== 'boolean') throw new InputError()
      update.sensitive = input.sensitive
    }
    if (input.archived !== undefined) {
      if (typeof input.archived !== 'boolean') throw new InputError()
      update.archived = input.archived
    }
    if (!Object.keys(update).length) throw new InputError()
    update.updated_at = new Date().toISOString()
    const { data, error } = await db.from('corporate_mail_templates').update(update).eq('id', id)
      .select('id,name,subject,html,text_body,sensitive,archived,template_key,is_builtin,created_at,updated_at').maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    await audit(actor.id, 'update', 'template', id)
    return json({ template: data })
  } catch (error) { return failure(error) }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'template-write', 30)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const { data: existing, error: lookupError } = await db.from('corporate_mail_templates')
      .select('id,is_builtin').eq('id', id).maybeSingle()
    if (lookupError) throw lookupError
    if (!existing) return denied(404)
    if (existing.is_builtin === true) return json({
      error: { code: 'built_in_template', message: 'Built-in templates cannot be deleted. Archive the template instead.' },
    }, 409)
    const { data, error } = await db.from('corporate_mail_templates').delete().eq('id', id).select('id').maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    await audit(actor.id, 'delete', 'template', id)
    return json({ deleted: true })
  } catch (error) { return failure(error) }
}
