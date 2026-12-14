import { NextRequest } from 'next/server'
import { audit, allowRequest, db, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'
import { messageSnapshotHash } from '@/lib/corporate-mail/confirmation'

type RouteContext = { params: Promise<{ id: string }> }

function scheduledDate(value: unknown) {
  if (typeof value !== 'string') throw new InputError('scheduledAt must be an ISO timestamp')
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
    if (!await allowRequest(actor.id, request, 'schedule', 20)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const input = await readJson(request, 2048)
    if (!isObject(input) || typeof input.confirmationId !== 'string' || !uuidPattern.test(input.confirmationId)) throw new InputError()
    const at = scheduledDate(input.scheduledAt)
    const { data: current, error } = await db.from('corporate_mail_messages').select('status')
      .eq('id', id).is('deleted_at', null).maybeSingle()
    if (error) throw error
    if (!current) return denied(404)
    if (current.status !== 'scheduled') throw new InputError('Only scheduled messages can be rescheduled')
    const { data: contentHash, error: snapshotError } = await db.rpc('corporate_mail_content_snapshot', { p_message_id: id })
    if (snapshotError || typeof contentHash !== 'string') throw new Error('Could not snapshot scheduled message')
    const { data: currentSchedule, error: currentScheduleError } = await db.from('corporate_mail_messages')
      .select('scheduled_at').eq('id', id).is('deleted_at', null).maybeSingle()
    if (currentScheduleError) throw currentScheduleError
    if (!currentSchedule?.scheduled_at) return denied(409)
    const actionData = {
      scheduledAt: at,
      contentHash,
      previousScheduledAt: new Date(currentSchedule.scheduled_at).toISOString(),
    }
    const snapshotHash = await messageSnapshotHash(id, actionData)
    if (!snapshotHash) return denied(404)
    const { data: scheduled, error: scheduleError } = await db.rpc('corporate_mail_schedule_confirmed', {
      p_confirmation_id: input.confirmationId,
      p_actor_id: actor.id,
      p_message_id: id,
      p_scheduled_at: at,
      p_content_hash: contentHash,
      p_snapshot_hash: snapshotHash,
      p_action: 'reschedule',
    })
    if (scheduleError) throw scheduleError
    if (scheduled !== true) return denied(403)
    const { data, error: updateError } = await db.from('corporate_mail_messages')
      .select('id,subject,html,text_body,to_recipients,cc_recipients,bcc_recipients,delivery_mode,from_identity_id,signature_id,template_id,template_version_id,personalization,status,scheduled_at,created_at,updated_at')
      .eq('id', id).single()
    if (updateError) throw updateError
    await audit(actor.id, 'reschedule', 'message', id)
    return json({ message: data, deliveries: [] })
  } catch (error) { return failure(error) }
}
