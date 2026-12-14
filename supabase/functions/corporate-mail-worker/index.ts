import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isAdminEmail } from '../../../lib/admin-email.ts'
import { buildResendPayload } from './payload.ts'
import { acquireProviderSlot } from './rate-limit.ts'

const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
const workerSecretPattern = /^[A-Za-z0-9_-]{43}$/

function secretMatches(actual: string, expected: string) {
  const encoder = new TextEncoder()
  const actualBytes = encoder.encode(actual.slice(0, 51))
  const left = new Uint8Array(50)
  left.set(actualBytes.subarray(0, 50))
  const right = encoder.encode(`Bearer ${expected}`)
  let mismatch = actual.length ^ 50
  for (let index = 0; index < 50; index++) mismatch |= left[index] ^ right[index]
  return mismatch === 0
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!)
}

function interpolate(value: string, variables: Record<string, string>, html: boolean, header = false) {
  return value.replace(/\{\{\s*([a-zA-Z0-9_]{1,64})\s*\}\}/g, (_match, key: string) => {
    const replacement = Object.prototype.hasOwnProperty.call(variables, key) ? variables[key] : ''
    return html ? escapeHtml(replacement) : header ? replacement.replace(/[\u0000-\u001f\u007f]/g, ' ') : replacement
  })
}

function jsonResponse(status: number, body: Record<string, number | string>) {
  return new Response(JSON.stringify(body), { status, headers })
}

Deno.serve(async request => {
  if (request.method !== 'POST') return jsonResponse(405, { error: 'method_not_allowed' })
  const workerSecret = Deno.env.get('CORPORATE_MAIL_WORKER_SECRET') || ''
  if (!workerSecretPattern.test(workerSecret)) return jsonResponse(503, { error: 'worker_not_configured' })
  if (!secretMatches(request.headers.get('authorization') || '', workerSecret)) {
    return jsonResponse(401, { error: 'unauthorized' })
  }
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
  const resendKey = Deno.env.get('RESEND_API_KEY') || ''
  if (!supabaseUrl || !serviceKey || !resendKey) return jsonResponse(503, { error: 'worker_not_configured' })
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  async function isActiveAdmin(userId: string) {
    const { data, error } = await db.auth.admin.getUserById(userId)
    if (error || !data.user?.email || !isAdminEmail(data.user.email)) return false
    const user = data.user as unknown as { banned_until?: string | null; deleted_at?: string | null }
    return !user.deleted_at && (!user.banned_until || Date.parse(user.banned_until) <= Date.now())
  }
  async function reserveProviderSlot() {
    return acquireProviderSlot(async () => {
      const { data, error } = await db.rpc('corporate_mail_reserve_resend_slot')
      if (error) throw new Error('rate_limit_unavailable')
      return data === true
    }, milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)))
  }
  async function verifySenderDomain(email: string) {
    const domain = email.split('@')[1]?.toLowerCase()
    if (!domain) return false
    if (!(await reserveProviderSlot())) return null
    const response = await fetch('https://api.resend.com/domains', {
      headers: { Authorization: `Bearer ${resendKey}` },
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error('sender_verification_unavailable')
    const result = await response.json() as { data?: Array<{ name?: string; status?: string }> }
    return (result.data || []).some(item => item.name?.toLowerCase() === domain && item.status === 'verified')
  }
  const now = new Date().toISOString()
  await db.from('corporate_mail_rate_limits').delete()
    .lt('window_started_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
  await db.from('corporate_mail_webhook_events').delete()
    .lt('received_at', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())

  const staleAt = new Date(Date.now() - 5 * 60 * 1000).toISOString()
  const { data: stale, error: staleError } = await db.from('corporate_mail_deliveries')
    .select('id,message_id').eq('status', 'sending').lt('last_attempt_at', staleAt).limit(100)
  if (staleError) return jsonResponse(503, { error: 'queue_unavailable' })
  const staleMessageIds = [...new Set((stale || []).map((row: { message_id: string }) => row.message_id))]
  for (const row of stale || []) {
    await db.from('corporate_mail_deliveries').update({
      status: 'unknown', error_code: 'worker_interrupted_outcome_unknown', updated_at: now,
    }).eq('id', row.id).eq('status', 'sending')
  }
  for (const messageId of staleMessageIds) {
    await db.from('corporate_mail_deliveries').update({ status: 'cancelled', updated_at: now })
      .eq('message_id', messageId).eq('status', 'queued')
    await db.from('corporate_mail_messages').update({ status: 'unknown', updated_at: now })
      .eq('id', messageId).in('status', ['queued', 'sending'])
  }

  const { data: dueMessages, error: dueError } = await db.from('corporate_mail_messages')
    .select('id,scheduled_actor_id').eq('status', 'scheduled').lte('scheduled_at', now).is('deleted_at', null).limit(25)
  if (dueError) return jsonResponse(503, { error: 'schedule_unavailable' })
  for (const message of dueMessages || []) {
    if (!message.scheduled_actor_id || !(await isActiveAdmin(message.scheduled_actor_id))) {
      await db.from('corporate_mail_messages').update({
        status: 'failed', execution_error_code: 'schedule_actor_not_admin', updated_at: new Date().toISOString(),
      }).eq('id', message.id).eq('status', 'scheduled')
    }
  }

  const { error: scheduleError } = await db.rpc('corporate_mail_claim_due')
  if (scheduleError) return jsonResponse(503, { error: 'schedule_unavailable' })
  const { data: batch, error: batchError } = await db.rpc('corporate_mail_claim_deliveries', { p_limit: 10 })
  if (batchError) return jsonResponse(503, { error: 'queue_unavailable' })
  const deliveryRows = batch || []
  const messageIds = [...new Set(deliveryRows.map((row: { message_id: string }) => row.message_id))]
  const attachmentCache = new Map<string, Array<{ filename: string; content: string }>>()
  const messageCache = new Map<string, Record<string, any>>()
  const senderCache = new Map<string, Record<string, any>>()
  const blockedMessages = new Set<string>()
  let accepted = 0
  let failed = 0
  let unknown = 0

  async function markUnknown(messageId: string) {
    blockedMessages.add(messageId)
    await db.from('corporate_mail_deliveries').update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('message_id', messageId).eq('status', 'queued')
    await db.from('corporate_mail_messages').update({ status: 'unknown', updated_at: new Date().toISOString() })
      .eq('id', messageId).in('status', ['queued', 'sending'])
    await db.from('corporate_mail_automation_runs').update({
      status: 'unknown', error_code: 'provider_outcome_unknown', updated_at: new Date().toISOString(),
    }).eq('message_id', messageId).eq('status', 'queued')
  }

  async function failMessage(messageId: string, errorCode: string) {
    blockedMessages.add(messageId)
    await db.from('corporate_mail_deliveries').update({
      status: 'failed', error_code: errorCode, updated_at: new Date().toISOString(),
    }).eq('message_id', messageId).in('status', ['queued', 'sending'])
    await db.from('corporate_mail_messages').update({
      status: 'failed', execution_error_code: errorCode, updated_at: new Date().toISOString(),
    }).eq('id', messageId).in('status', ['queued', 'sending'])
    await db.from('corporate_mail_automation_runs').update({
      status: 'failed', error_code: errorCode, updated_at: new Date().toISOString(),
    }).eq('message_id', messageId).eq('status', 'queued')
  }

  async function attachmentsFor(messageId: string) {
    const cached = attachmentCache.get(messageId)
    if (cached) return cached
    const { data: rows, error } = await db.from('corporate_mail_attachments')
      .select('storage_path,file_name,file_size').eq('message_id', messageId).limit(11)
    if (error || (rows || []).length > 10) throw new Error('attachments_unavailable')
    let total = 0
    const items: Array<{ filename: string; content: string }> = []
    for (const row of rows || []) {
      total += row.file_size
      if (total > 15 * 1024 * 1024) throw new Error('attachment_limit')
      const { data, error: downloadError } = await db.storage.from('corporate-mail-attachments').download(row.storage_path)
      if (downloadError || !data) throw new Error('attachment_unavailable')
      const bytes = new Uint8Array(await data.arrayBuffer())
      let binary = ''
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
      }
      items.push({ filename: row.file_name, content: btoa(binary) })
    }
    attachmentCache.set(messageId, items)
    return items
  }

  for (const delivery of deliveryRows) {
    const messageId = delivery.message_id as string
    if (blockedMessages.has(messageId)) {
      await db.from('corporate_mail_deliveries').update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('id', delivery.id).eq('status', 'sending')
      continue
    }
    let providerAttempted = false
    let automationRunId: string | null = null
    try {
      let message = messageCache.get(messageId)
      if (!message) {
        const { data, error } = await db.from('corporate_mail_messages')
            .select('id,subject,html,text_body,to_recipients,cc_recipients,bcc_recipients,delivery_mode,from_identity_id,signature_id,template_id,personalization,status,scheduled_at,scheduled_actor_id,scheduled_content_hash,automation_run_id')
          .eq('id', messageId).is('deleted_at', null).single()
        if (error || !data) throw new Error('message_unavailable')
        message = data
        messageCache.set(messageId, message)
      }
      automationRunId = message.automation_run_id as string | null
      const { data: latest, error: latestError } = await db.from('corporate_mail_messages')
        .select('status').eq('id', messageId).maybeSingle()
      if (latestError) throw new Error('message_unavailable')
      if (!latest || !['queued', 'sending'].includes(latest.status)) {
        await db.from('corporate_mail_deliveries').update({ status: 'cancelled', updated_at: new Date().toISOString() })
          .eq('id', delivery.id).eq('status', 'sending')
        continue
      }
      if (latest.status === 'queued') {
        const { data: transitioned, error: transitionError } = await db.from('corporate_mail_messages')
          .update({ status: 'sending', updated_at: new Date().toISOString() })
          .eq('id', messageId).eq('status', 'queued').select('id').maybeSingle()
        if (transitionError) throw new Error('message_unavailable')
        if (!transitioned) {
          const { data: current } = await db.from('corporate_mail_messages').select('status').eq('id', messageId).maybeSingle()
          if (!current || !['queued', 'sending'].includes(current.status)) {
            await db.from('corporate_mail_deliveries').update({ status: 'cancelled', updated_at: new Date().toISOString() })
              .eq('id', delivery.id).eq('status', 'sending')
            continue
          }
        }
      }

      if (message.scheduled_at) {
        const { data: validSchedule, error: scheduleValidationError } = await db.rpc(
          'corporate_mail_validate_scheduled_message', { p_message_id: messageId },
        )
        if (scheduleValidationError || validSchedule !== true) {
          await failMessage(messageId, 'schedule_validation_failed')
          failed++
          continue
        }
        if (!message.scheduled_actor_id || !(await isActiveAdmin(message.scheduled_actor_id))) {
          await failMessage(messageId, 'schedule_actor_not_admin')
          failed++
          continue
        }
      }

      if (message.automation_run_id) {
        const { data: run, error: runError } = await db.from('corporate_mail_automation_runs')
          .select('id,automation_id,status').eq('id', message.automation_run_id).maybeSingle()
        if (runError || !run) {
          await failMessage(messageId, 'automation_run_unavailable')
          failed++
          continue
        }
        const { data: automation, error: automationError } = await db.from('corporate_mail_automations')
          .select('enabled,template_id,from_identity_id').eq('id', run.automation_id).maybeSingle()
        if (automationError || !automation?.enabled ||
          automation.template_id !== message.template_id || automation.from_identity_id !== message.from_identity_id) {
          await failMessage(messageId, 'automation_disabled_or_changed')
          failed++
          continue
        }
      }

      let sender = senderCache.get(messageId)
      if (!sender) {
        const { data, error } = await db.from('corporate_mail_identities')
          .select('email,name,verified_at').eq('id', message.from_identity_id).single()
        if (error || !data?.verified_at) throw new Error('sender_unavailable')
        sender = data
        senderCache.set(messageId, sender)
      }
      let html = message.html as string
      let text = message.text_body as string
      if (message.signature_id) {
        const { data: signature, error } = await db.from('corporate_mail_signatures')
          .select('html,text_body').eq('id', message.signature_id).maybeSingle()
        if (error) throw new Error('signature_unavailable')
        if (signature) {
          html += signature.html ? `<br>${signature.html}` : ''
          text += signature.text_body ? `\n\n${signature.text_body}` : ''
        }
      }
      const attachments = await attachmentsFor(messageId)
      let verifiedSender: boolean | null
      try { verifiedSender = await verifySenderDomain(sender.email) }
      catch { throw new Error('sender_verification_unavailable') }
      if (verifiedSender === null) {
        await db.from('corporate_mail_deliveries').update({
          status: 'queued',
          attempt_count: Math.max(0, delivery.attempt_count - 1),
          last_attempt_at: null,
          updated_at: new Date().toISOString(),
        }).eq('id', delivery.id).eq('status', 'sending')
        continue
      }
      if (!verifiedSender) {
        await failMessage(messageId, 'sender_domain_not_verified')
        failed++
        continue
      }
      if (!(await reserveProviderSlot())) {
        await db.from('corporate_mail_deliveries').update({
          status: 'queued',
          attempt_count: Math.max(0, delivery.attempt_count - 1),
          last_attempt_at: null,
          updated_at: new Date().toISOString(),
        }).eq('id', delivery.id).eq('status', 'sending')
        continue
      }
      providerAttempted = true
      const providerResponse = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': delivery.idempotency_key,
        },
        body: JSON.stringify(buildResendPayload({
          message: message as Parameters<typeof buildResendPayload>[0]['message'],
          delivery: delivery as Parameters<typeof buildResendPayload>[0]['delivery'],
          sender: sender as { email: string; name?: string },
          html,
          text,
          attachments,
        })),
        signal: AbortSignal.timeout(10000),
      })
      if (providerResponse.ok) {
        const result = await providerResponse.json() as { id?: string }
        if (!result.id) {
          await db.from('corporate_mail_deliveries').update({
            status: 'unknown', error_code: 'missing_provider_id', updated_at: new Date().toISOString(),
          }).eq('id', delivery.id)
          await markUnknown(messageId)
          unknown++
        } else {
          const { error } = await db.from('corporate_mail_deliveries').update({
            status: 'accepted', provider_id: result.id, accepted_at: new Date().toISOString(),
            error_code: null, updated_at: new Date().toISOString(),
          }).eq('id', delivery.id).eq('status', 'sending')
          if (error) {
            await markUnknown(messageId)
            unknown++
          } else {
            if (message.automation_run_id) await db.from('corporate_mail_automation_runs').update({
              status: 'accepted', error_code: null, updated_at: new Date().toISOString(),
            }).eq('message_id', messageId)
            accepted++
          }
        }
      } else {
        const definite = providerResponse.status >= 400 && providerResponse.status < 500 && providerResponse.status !== 429
        await db.from('corporate_mail_deliveries').update({
          status: definite ? 'failed' : 'unknown',
          error_code: `provider_${providerResponse.status}`,
          updated_at: new Date().toISOString(),
        }).eq('id', delivery.id)
        if (message.automation_run_id) await db.from('corporate_mail_automation_runs').update({
          status: definite ? 'failed' : 'unknown',
          error_code: `provider_${providerResponse.status}`,
          updated_at: new Date().toISOString(),
        }).eq('message_id', messageId)
        if (definite) failed++
        else {
          await markUnknown(messageId)
          unknown++
        }
      }
    } catch {
      const status = providerAttempted ? 'unknown' : 'failed'
      await db.from('corporate_mail_deliveries').update({
        status, error_code: providerAttempted ? 'transport_outcome_unknown' : 'worker_preflight_failed',
        updated_at: new Date().toISOString(),
      }).eq('id', delivery.id).eq('status', 'sending')
      if (automationRunId) await db.from('corporate_mail_automation_runs').update({
        status: status === 'unknown' ? 'unknown' : 'failed',
        error_code: providerAttempted ? 'transport_outcome_unknown' : 'worker_preflight_failed',
        updated_at: new Date().toISOString(),
      }).eq('id', automationRunId)
      if (status === 'failed') failed++
      else {
        await markUnknown(messageId)
        unknown++
      }
    }
  }

  for (const messageId of messageIds) {
    const { data: states, error } = await db.from('corporate_mail_deliveries')
      .select('status').eq('message_id', messageId)
    if (error) continue
    const values = (states || []).map((row: { status: string }) => row.status)
    const nextStatus = values.includes('unknown') ? 'unknown'
      : values.includes('sending') ? 'sending'
        : values.includes('queued') ? 'queued'
          : values.includes('complained') ? 'complained'
            : values.includes('bounced') ? 'bounced'
              : values.includes('deferred') ? 'deferred'
                : values.includes('failed') ? 'failed'
                  : values.length > 0 && values.every((value: string) => value === 'delivered') ? 'delivered' : 'accepted'
    await db.from('corporate_mail_messages').update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', messageId).in('status', ['queued', 'sending'])
  }
  return jsonResponse(200, { processed: deliveryRows.length, accepted, failed, unknown })
})
