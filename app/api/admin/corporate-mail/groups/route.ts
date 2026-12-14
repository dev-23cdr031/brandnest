import { NextRequest } from 'next/server'
import { audit, allowRequest, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin } from '@/lib/corporate-mail/server'
import { normalizeGroupName, normalizeGroupRecipients } from '@/lib/corporate-mail/recipient-groups'

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'groups-read')) return denied(429)
    const { data, error } = await db.from('corporate_mail_groups')
      .select('id,name,recipients').order('updated_at', { ascending: false }).limit(200)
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
    if (!await allowRequest(actor.id, request, 'groups-write', 30)) return denied(429)
    const input = await readJson(request, 64_000)
    if (!isObject(input)) throw new InputError()
    const name = normalizeGroupName(input.name)
    const recipients = normalizeGroupRecipients(input.recipients)
    if (!name || !recipients) throw new InputError('Provide a group name and 1–100 unique valid email recipients')

    const { data, error } = await db.from('corporate_mail_groups').insert({
      name, recipients, created_by: actor.id,
    }).select('id,name,recipients').single()
    if (error) throw error
    await audit(actor.id, 'create', 'recipient_group', data.id, { recipientCount: recipients.length })
    return json({ group: data }, 201)
  } catch (error) { return failure(error) }
}
