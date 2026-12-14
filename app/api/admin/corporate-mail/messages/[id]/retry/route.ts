import { NextRequest } from 'next/server'
import { audit, allowRequest, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'
import { consumeConfirmation } from '@/lib/corporate-mail/confirmation'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'retry', 10)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const input = await readJson(request, 1024)
    if (!isObject(input) || typeof input.confirmationId !== 'string' || !uuidPattern.test(input.confirmationId)) throw new InputError()
    const { data: message, error } = await db.from('corporate_mail_messages').select('status')
      .eq('id', id).is('deleted_at', null).maybeSingle()
    if (error) throw error
    if (!message) return denied(404)
    if (message.status !== 'failed') throw new InputError('Only definitively failed messages can be retried; unknown outcomes cannot be retried')
    if (!await consumeConfirmation(input.confirmationId, actor.id, id, 'retry')) return denied(403)
    const { data: retried, error: retryError } = await db.rpc('corporate_mail_prepare_retry', { p_message_id: id })
    if (retryError) throw retryError
    if (typeof retried !== 'number' || retried < 1) {
      throw new InputError('No definitive failed deliveries remain or the attempt limit was reached')
    }
    await audit(actor.id, 'retry', 'message', id, { retriedDeliveries: retried })
    const [{ data: refreshed, error: refreshedError }, { data: deliveries, error: listError }] = await Promise.all([
      db.from('corporate_mail_messages')
        .select('id,subject,html,text_body,to_recipients,cc_recipients,bcc_recipients,delivery_mode,from_identity_id,signature_id,template_id,template_version_id,personalization,status,scheduled_at,created_at,updated_at')
        .eq('id', id).single(),
      db.from('corporate_mail_deliveries').select('id,message_id,recipient,status,provider_id,attempt_count,accepted_at,delivered_at,error_code,created_at')
        .eq('message_id', id).order('created_at'),
    ])
    if (refreshedError || listError) throw new Error('Could not reload delivery state')
    return json({ message: refreshed, deliveries: deliveries || [] })
  } catch (error) { return failure(error) }
}
