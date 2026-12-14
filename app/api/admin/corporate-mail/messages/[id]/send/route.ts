import { NextRequest } from 'next/server'
import { audit, allowRequest, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'
import { consumeConfirmation } from '@/lib/corporate-mail/confirmation'
import { queueMessage } from '@/lib/corporate-mail/delivery'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'send', 20)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const input = await readJson(request, 1024)
    if (!isObject(input) || typeof input.confirmationId !== 'string' || !uuidPattern.test(input.confirmationId)) throw new InputError()
    const { data: current, error } = await db.from('corporate_mail_messages')
      .select('status').eq('id', id).is('deleted_at', null).maybeSingle()
    if (error) throw error
    if (!current) return denied(404)
    if (current.status !== 'draft') throw new InputError('Only drafts can be sent directly')
    if (!await consumeConfirmation(input.confirmationId, actor.id, id, 'send')) return denied(403)
    if (!await queueMessage(id)) return denied(409)
    await audit(actor.id, 'send_requested', 'message', id)
    const { data: message, error: messageError } = await db.from('corporate_mail_messages')
      .select('id,subject,html,text_body,to_recipients,cc_recipients,bcc_recipients,delivery_mode,from_identity_id,signature_id,template_id,template_version_id,personalization,status,scheduled_at,created_at,updated_at')
      .eq('id', id).single()
    if (messageError) throw messageError
    const { data: deliveries, error: deliveriesError } = await db.from('corporate_mail_deliveries')
      .select('id,message_id,recipient,status,provider_id,attempt_count,accepted_at,delivered_at,error_code,created_at')
      .eq('message_id', id).order('created_at')
    if (deliveriesError) throw deliveriesError
    return json({ message, deliveries: deliveries || [] })
  } catch (error) { return failure(error) }
}
