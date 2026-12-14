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
    if (!await allowRequest(actor.id, request, 'signature-write', 30)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const input = await readJson(request, 24000)
    if (!isObject(input)) throw new InputError()
    const update: Record<string, unknown> = {}
    for (const key of ['name', 'html', 'text_body']) {
      if (input[key] === undefined) continue
      const max = key === 'name' ? 120 : 10000
      if (!boundedString(input[key], max, key === 'text_body' ? 0 : 1)) throw new InputError()
      update[key] = key === 'name' ? (input[key] as string).trim()
        : key === 'html' ? sanitizeEmailHtml(input[key] as string) : input[key]
    }
    if (!Object.keys(update).length) throw new InputError()
    update.updated_at = new Date().toISOString()
    const { data, error } = await db.from('corporate_mail_signatures').update(update).eq('id', id)
      .select('id,name,html,text_body,created_at,updated_at').maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    await audit(actor.id, 'update', 'signature', id)
    return json({ signature: data })
  } catch (error) { return failure(error) }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'signature-write', 30)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const { data, error } = await db.from('corporate_mail_signatures').delete().eq('id', id).select('id').maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    await audit(actor.id, 'delete', 'signature', id)
    return json({ deleted: true })
  } catch (error) { return failure(error) }
}
