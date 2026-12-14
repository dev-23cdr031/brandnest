import 'server-only'
import { createHash } from 'node:crypto'
import { db } from '@/lib/corporate-mail/server'

export async function messageSnapshotHash(messageId: string, actionData: Record<string, unknown> = {}) {
  if (!db) throw new Error('Unavailable')
  const { data: message, error } = await db.from('corporate_mail_messages')
    .select('id,subject,html,text_body,to_recipients,cc_recipients,bcc_recipients,delivery_mode,from_identity_id,signature_id,template_id,template_version_id,personalization,status,scheduled_at')
    .eq('id', messageId).is('deleted_at', null).maybeSingle()
  if (error) throw error
  if (!message) return null
  const [signatureResult, identityResult, attachmentResult, deliveryResult] = await Promise.all([
    message.signature_id
      ? db.from('corporate_mail_signatures').select('name,html,text_body').eq('id', message.signature_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    message.from_identity_id
      ? db.from('corporate_mail_identities').select('email,name,verified_at').eq('id', message.from_identity_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db.from('corporate_mail_attachments').select('id,file_name,mime_type,file_size').eq('message_id', messageId).order('id'),
    db.from('corporate_mail_deliveries').select('id,recipient,status,attempt_count,idempotency_key')
      .eq('message_id', messageId).order('id'),
  ])
  if (signatureResult.error || identityResult.error || attachmentResult.error || deliveryResult.error) {
    throw new Error('Could not verify message snapshot')
  }
  const snapshot = {
    id: message.id,
    subject: message.subject,
    html: message.html,
    text_body: message.text_body,
    to_recipients: message.to_recipients,
    cc_recipients: message.cc_recipients,
    bcc_recipients: message.bcc_recipients,
    delivery_mode: message.delivery_mode,
    from_identity_id: message.from_identity_id,
    signature_id: message.signature_id,
    signature: signatureResult.data,
    sender: identityResult.data,
    template_id: message.template_id,
    template_version_id: message.template_version_id,
    status: message.status,
    scheduled_at: message.scheduled_at,
    personalization: message.personalization,
    attachments: attachmentResult.data,
    deliveries: deliveryResult.data,
    actionData,
  }
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
}

export async function consumeConfirmation(
  confirmationId: string, actorId: string, messageId: string,
  action: 'send' | 'schedule' | 'reschedule' | 'retry',
  actionData: Record<string, unknown> = {},
) {
  const snapshotHash = await messageSnapshotHash(messageId, actionData)
  if (!snapshotHash || !db) return false
  const { data, error } = await db.rpc('corporate_mail_consume_confirmation', {
    p_confirmation_id: confirmationId,
    p_actor_id: actorId,
    p_message_id: messageId,
    p_snapshot_hash: snapshotHash,
    p_action: action,
  })
  if (error) throw error
  return data === true
}
