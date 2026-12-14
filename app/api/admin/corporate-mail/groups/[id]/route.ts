import { NextRequest } from 'next/server'
import { audit, allowRequest, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'
import { normalizeGroupName, normalizeGroupRecipients } from '@/lib/corporate-mail/recipient-groups'

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'groups-write', 30)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const input = await readJson(request, 64_000)
    if (!isObject(input)) throw new InputError()

    const update: Record<string, unknown> = {}
    if (input.name !== undefined) {
      const name = normalizeGroupName(input.name)
      if (!name) throw new InputError('Group name must contain 1–120 characters')
      update.name = name
    }
    if (input.recipients !== undefined) {
      const recipients = normalizeGroupRecipients(input.recipients)
      if (!recipients) throw new InputError('Provide 1–100 unique valid email recipients')
      update.recipients = recipients
    }
    if (!Object.keys(update).length) throw new InputError('Provide a group name or recipient list')
    update.updated_at = new Date().toISOString()

    const { data, error } = await db.from('corporate_mail_groups').update(update).eq('id', id)
      .select('id,name,recipients').maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    const recipientCount = Array.isArray(data.recipients) ? data.recipients.length : 0
    await audit(actor.id, 'update', 'recipient_group', id, { recipientCount })
    return json({ group: data })
  } catch (error) { return failure(error) }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'groups-write', 30)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()

    const { data, error } = await db.from('corporate_mail_groups').delete().eq('id', id)
      .select('id').maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    await audit(actor.id, 'delete', 'recipient_group', id)
    return json({ deleted: true })
  } catch (error) { return failure(error) }
}
