import { createHmac, timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db, uuidPattern } from '@/lib/corporate-mail/server'

const maxBytes = 64 * 1024

function validSignature(id: string, timestamp: string, signatureHeader: string, body: string, secret: string) {
  const timestampNumber = Number(timestamp)
  if (!Number.isInteger(timestampNumber) || Math.abs(Date.now() / 1000 - timestampNumber) > 300) return false
  const secretValue = secret.startsWith('whsec_') ? secret.slice(6) : secret
  let secretBytes: Buffer
  try { secretBytes = Buffer.from(secretValue, 'base64') } catch { return false }
  const expected = createHmac('sha256', secretBytes).update(`${id}.${timestamp}.${body}`).digest()
  return signatureHeader.split(/\s+/).some(entry => {
    const [version, encoded] = entry.split(',')
    if (version !== 'v1' || !encoded) return false
    try {
      const actual = Buffer.from(encoded, 'base64')
      return actual.length === expected.length && timingSafeEqual(actual, expected)
    } catch { return false }
  })
}

function response(status: number) {
  return NextResponse.json({ received: status < 300 }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET
  if (!secret || !db) return response(503)
  const length = Number(request.headers.get('content-length'))
  if (!Number.isFinite(length) || length < 1 || length > maxBytes) return response(413)
  const id = request.headers.get('svix-id') || ''
  const timestamp = request.headers.get('svix-timestamp') || ''
  const signature = request.headers.get('svix-signature') || ''
  const rawBody = await request.text()
  if (Buffer.byteLength(rawBody, 'utf8') > maxBytes ||
    !validSignature(id, timestamp, signature, rawBody, secret)) return response(401)
  let event: {
    type?: string
    data?: { email_id?: string; id?: string; tags?: Array<{ name?: string; value?: string }> | Record<string, string> }
  }
  try { event = JSON.parse(rawBody) } catch { return response(400) }
  const eventType = event.type || ''
  const providerId = event.data?.email_id || event.data?.id || ''
  const tags = event.data?.tags
  const tagValue = (name: string) => Array.isArray(tags)
    ? tags.find(tag => tag.name === name)?.value || ''
    : tags && typeof tags === 'object' ? tags[name] || '' : ''
  const taggedDeliveryId = tagValue('bn_delivery_id')
  const taggedMessageId = tagValue('bn_message_id')
  const typeToStatus: Record<string, 'delivered' | 'bounced' | 'complained' | 'deferred' | 'failed'> = {
    'email.delivered': 'delivered',
    'email.bounced': 'bounced',
    'email.complained': 'complained',
    'email.delivery_delayed': 'deferred',
    'email.failed': 'failed',
  }
  const status = typeToStatus[eventType]
  if (!id || id.length > 200 || !status || !providerId || providerId.length > 200) return response(400)

  const update: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  }
  if (status === 'delivered') update.delivered_at = new Date().toISOString()
  const allowedPrior = status === 'delivered' ? ['sending', 'accepted', 'deferred', 'unknown', 'delivered']
    : status === 'complained' ? ['sending', 'accepted', 'deferred', 'unknown', 'delivered', 'complained']
      : status === 'bounced' ? ['sending', 'accepted', 'deferred', 'unknown', 'bounced']
        : status === 'failed' ? ['sending', 'accepted', 'deferred', 'unknown']
          : ['sending', 'accepted', 'deferred', 'unknown']
  let { data: changed, error: updateError } = await db.from('corporate_mail_deliveries')
    .update({ ...update, provider_id: providerId }).eq('provider_id', providerId).in('status', allowedPrior)
    .select('message_id').maybeSingle()
  if (updateError) return response(503)
  if (!changed && uuidPattern.test(taggedDeliveryId) && uuidPattern.test(taggedMessageId)) {
    const { data: tagged } = await db.from('corporate_mail_deliveries').select('message_id')
      .eq('id', taggedDeliveryId).eq('message_id', taggedMessageId)
      .in('status', ['sending', 'accepted', 'deferred', 'unknown']).maybeSingle()
    if (tagged) {
      const { data, error } = await db.from('corporate_mail_deliveries')
        .update({ ...update, provider_id: providerId }).eq('id', taggedDeliveryId)
        .in('status', allowedPrior).select('message_id').maybeSingle()
      if (error) return response(503)
      changed = data
    }
  }
  if (changed) {
    const { error: runUpdateError } = await db.from('corporate_mail_automation_runs').update({
      status: status === 'delivered' ? 'delivered' : 'failed',
      error_code: status === 'delivered' ? null : `provider_${status}`,
      updated_at: new Date().toISOString(),
    }).eq('message_id', changed.message_id).in('status', ['queued', 'accepted', 'unknown'])
    if (runUpdateError) return response(503)
    const { data: rows, error: rowsError } = await db.from('corporate_mail_deliveries')
      .select('status').eq('message_id', changed.message_id)
    if (rowsError) return response(503)
    let states = (rows || []).map(row => row.status as string)
    if (!states.includes('unknown') && states.includes('cancelled')) {
      const { error: cancelledError } = await db.from('corporate_mail_deliveries')
        .update({ status: 'failed', error_code: 'not_attempted_after_unknown', updated_at: new Date().toISOString() })
        .eq('message_id', changed.message_id).eq('status', 'cancelled')
      if (cancelledError) return response(503)
      states = states.map(value => value === 'cancelled' ? 'failed' : value)
    }
    const terminal = states.length > 0 && states.every(value =>
      ['delivered', 'bounced', 'complained', 'failed', 'cancelled'].includes(value))
    const aggregate = states.includes('unknown') ? 'unknown'
      : states.includes('sending') ? 'sending'
        : states.includes('queued') ? 'queued'
          : states.includes('complained') ? 'complained'
            : states.includes('bounced') ? 'bounced'
              : states.includes('deferred') ? 'deferred'
                : terminal && (states.includes('failed') || states.includes('cancelled')) ? 'failed'
                  : states.length > 0 && states.every(value => value === 'delivered') ? 'delivered' : 'accepted'
    const { error: messageError } = await db.from('corporate_mail_messages')
      .update({ status: aggregate, updated_at: new Date().toISOString() })
      .eq('id', changed.message_id)
    if (messageError) return response(503)
  }
  const { error: eventError } = await db.from('corporate_mail_webhook_events').insert({ event_id: id, event_type: eventType })
  if (eventError && eventError.code !== '23505') return response(503)
  return response(200)
}
