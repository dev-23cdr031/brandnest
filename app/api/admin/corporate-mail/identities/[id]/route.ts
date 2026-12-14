import { NextRequest } from 'next/server'
import { audit, allowRequest, boundedString, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'identity-write', 20)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const input = await readJson(request, 1024)
    if (!isObject(input) || !boundedString(input.name, 120)) throw new InputError()
    const { data, error } = await db.from('corporate_mail_identities').update({ name: input.name.trim() })
      .eq('id', id).select('id,email,name,verified_at,created_at').maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    await audit(actor.id, 'update', 'identity', id)
    return json({ identity: data })
  } catch (error) { return failure(error) }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'identity-write', 20)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const { data, error } = await db.from('corporate_mail_identities').delete().eq('id', id).select('id').maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    await audit(actor.id, 'delete', 'identity', id)
    return json({ deleted: true })
  } catch (error) { return failure(error) }
}
