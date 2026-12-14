import { NextRequest } from 'next/server'
import { audit, allowRequest, db, denied, failure, InputError, json, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'schedule', 20)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const { data, error } = await db.from('corporate_mail_messages')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', id).eq('status', 'scheduled').is('deleted_at', null)
      .select('id,subject,html,text_body,to_recipients,cc_recipients,bcc_recipients,delivery_mode,from_identity_id,signature_id,template_id,template_version_id,personalization,status,scheduled_at,created_at,updated_at')
      .maybeSingle()
    if (error) throw error
    if (!data) return denied(409)
    await audit(actor.id, 'cancel_schedule', 'message', id)
    return json({ message: data, deliveries: [] })
  } catch (error) { return failure(error) }
}
