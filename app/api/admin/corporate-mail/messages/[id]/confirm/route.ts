import { NextRequest } from 'next/server'
import { audit, allowRequest, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'
import { messageSnapshotHash } from '@/lib/corporate-mail/confirmation'

type RouteContext = { params: Promise<{ id: string }> }
const actions = ['send', 'schedule', 'reschedule', 'retry'] as const
function scheduleAt(value: unknown) {
  if (typeof value !== 'string') throw new InputError('scheduledAt is required for scheduling confirmation')
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp) || timestamp < Date.now() + 60_000 || timestamp > Date.now() + 365 * 86400_000) {
    throw new InputError('Schedule time must be between one minute and one year from now')
  }
  return new Date(timestamp).toISOString()
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'message-confirm', 30)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const input = await readJson(request, 1024)
    if (!isObject(input) || input.decisionAuthorized !== true || input.contentAccurate !== true ||
      typeof input.action !== 'string' || !(actions as readonly string[]).includes(input.action)) {
      throw new InputError('Explicitly confirm authorization, accuracy and the requested action')
    }
    const action = input.action as typeof actions[number]
    if ((action !== 'schedule' && action !== 'reschedule') && input.scheduledAt !== undefined) throw new InputError()
    const { data: message, error } = await db.from('corporate_mail_messages')
      .select('id,status,scheduled_at,from_identity_id').eq('id', id).is('deleted_at', null).maybeSingle()
    if (error) throw error
    if (!message) return denied(404)
    if (!message.from_identity_id) throw new InputError('Choose a verified sender identity before confirming')
    const { data: sender, error: senderError } = await db.from('corporate_mail_identities')
      .select('verified_at').eq('id', message.from_identity_id).maybeSingle()
    if (senderError) throw senderError
    if (!sender?.verified_at) throw new InputError('Choose a verified sender identity before confirming')
    let actionData: Record<string, unknown> = {}
    if (action === 'schedule' || action === 'reschedule') {
      const { data: contentHash, error: snapshotError } = await db.rpc('corporate_mail_content_snapshot', { p_message_id: id })
      if (snapshotError || typeof contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(contentHash)) {
        throw new Error('Could not snapshot scheduled message')
      }
      actionData = { scheduledAt: scheduleAt(input.scheduledAt), contentHash }
      if (action === 'reschedule') {
        if (typeof message.scheduled_at !== 'string') throw new InputError('Scheduled state is invalid')
        actionData.previousScheduledAt = new Date(message.scheduled_at).toISOString()
      }
    }
    const allowedStatus = action === 'send' || action === 'schedule' ? message.status === 'draft'
      : action === 'reschedule' ? message.status === 'scheduled'
        : message.status === 'failed'
    if (!allowedStatus) throw new InputError('Message state does not allow this action')
    const snapshotHash = await messageSnapshotHash(id, actionData)
    if (!snapshotHash) return denied(404)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString()
    const { data, error: insertError } = await db.from('corporate_mail_confirmations').insert({
      message_id: id, actor_id: actor.id, snapshot_hash: snapshotHash, action, action_data: actionData,
      decision_authorized: true, content_accurate: true, expires_at: expiresAt,
    }).select('id,expires_at').single()
    if (insertError) throw insertError
    await audit(actor.id, `confirm_${action}`, 'message', id, { confirmationId: data.id })
    return json({ confirmation: { id: data.id, expiresAt: data.expires_at, actionData } }, 201)
  } catch (error) { return failure(error) }
}
