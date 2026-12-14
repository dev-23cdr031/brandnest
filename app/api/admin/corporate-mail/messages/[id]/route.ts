import { NextRequest } from 'next/server'
import { audit, allowRequest, db, denied, failure, InputError, json, readJson, requireAdmin, sameOrigin, uuidPattern, isObject } from '@/lib/corporate-mail/server'
import { normalizeDraft } from '@/app/api/admin/corporate-mail/messages/route'

type RouteContext = { params: Promise<{ id: string }> }
const fields = 'id,subject,html,text_body,to_recipients,cc_recipients,bcc_recipients,delivery_mode,from_identity_id,signature_id,template_id,template_version_id,personalization,status,scheduled_at,created_at,updated_at'
const deliveryFields = 'id,message_id,recipient,status,provider_id,attempt_count,accepted_at,delivered_at,error_code,created_at'

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'messages-read')) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const { data: message, error } = await db.from('corporate_mail_messages').select(fields)
      .eq('id', id).is('deleted_at', null).maybeSingle()
    if (error) throw error
    if (!message) return denied(404)
    const [deliveryResult, attachmentResult] = await Promise.all([
      db.from('corporate_mail_deliveries').select(deliveryFields).eq('message_id', id).order('created_at'),
      db.from('corporate_mail_attachments').select('id,message_id,file_name,mime_type,file_size,created_at').eq('message_id', id).order('created_at'),
    ])
    if (deliveryResult.error || attachmentResult.error) throw new Error('Query failed')
    return json({ message, deliveries: deliveryResult.data || [], attachments: attachmentResult.data || [] })
  } catch (error) { return failure(error) }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'message-write', 60)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const input = await readJson(request)
    if (!isObject(input)) throw new InputError()
    const { data: current, error: currentError } = await db.from('corporate_mail_messages')
      .select(fields).eq('id', id).is('deleted_at', null).maybeSingle()
    if (currentError) throw currentError
    if (!current) return denied(404)
    if (current.status !== 'draft') throw new InputError('Only drafts can be edited')
    const normalized = await normalizeDraft({
      subject: input.subject === undefined ? current.subject : input.subject,
      html: input.html === undefined ? current.html : input.html,
      text_body: input.text_body === undefined ? current.text_body : input.text_body,
      to: input.to === undefined ? current.to_recipients : input.to,
      cc: input.cc === undefined ? current.cc_recipients : input.cc,
      bcc: input.bcc === undefined ? current.bcc_recipients : input.bcc,
      deliveryMode: input.deliveryMode === undefined ? current.delivery_mode : input.deliveryMode,
      fromIdentityId: input.fromIdentityId === undefined ? current.from_identity_id : input.fromIdentityId,
      signatureId: input.signatureId === undefined ? current.signature_id : input.signatureId,
      personalization: input.personalization === undefined ? current.personalization : input.personalization,
      templateId: null,
    })
    const { data, error } = await db.from('corporate_mail_messages').update({
      ...normalized, template_id: current.template_id, template_version_id: current.template_version_id,
      updated_at: new Date().toISOString(),
    }).eq('id', id).eq('status', 'draft').select(fields).maybeSingle()
    if (error) throw error
    if (!data) throw new InputError('Draft changed while it was being edited')
    await audit(actor.id, 'update', 'message', id)
    return json({ message: data })
  } catch (error) { return failure(error) }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'message-write', 60)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const { data, error } = await db.from('corporate_mail_messages').update({
      deleted_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq('id', id).eq('status', 'draft').is('deleted_at', null).select('id').maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    const { data: attachments, error: attachmentError } = await db.from('corporate_mail_attachments')
      .select('id,storage_path').eq('message_id', id)
    if (attachmentError) throw attachmentError
    if (attachments?.length) {
      const { error: storageError } = await db.storage.from('corporate-mail-attachments')
        .remove(attachments.map(item => item.storage_path))
      if (storageError) throw storageError
      const { error: deleteError } = await db.from('corporate_mail_attachments').delete().eq('message_id', id)
      if (deleteError) throw deleteError
    }
    await audit(actor.id, 'delete', 'message', id)
    return json({ deleted: true })
  } catch (error) { return failure(error) }
}
