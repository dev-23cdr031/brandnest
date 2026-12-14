import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import {
  allowRequest, audit, boundedString, db, denied, failure, InputError, isObject, json,
  parseCursor, parseLimit, readJson, recipients, requireAdmin, sameOrigin, uuidPattern,
} from '@/lib/corporate-mail/server'
import { sanitizeEmailHtml } from '@/lib/corporate-mail/html'

const fields = 'id,subject,html,text_body,to_recipients,cc_recipients,bcc_recipients,delivery_mode,from_identity_id,signature_id,template_id,template_version_id,personalization,status,scheduled_at,created_at,updated_at'
const listFields = 'id,subject,status,scheduled_at,created_at,updated_at'
const publicMessage = (row: Record<string, unknown>) => {
  const { request_hash: _hash, ...message } = row
  return message
}

function personalization(value: unknown, addresses: Set<string>) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 1000) throw new InputError('Invalid personalization')
  const found = new Set<string>()
  return value.map(item => {
    if (!isObject(item) || typeof item.recipientEmail !== 'string' ||
      !addresses.has(item.recipientEmail.trim().toLowerCase()) ||
      !isObject(item.variables) || Object.keys(item.variables).length > 30) throw new InputError('Invalid personalization')
    const email = item.recipientEmail.trim().toLowerCase()
    if (found.has(email)) throw new InputError('Duplicate personalization entry')
    found.add(email)
    const variables: Record<string, string> = {}
    for (const [key, val] of Object.entries(item.variables)) {
      if (!/^[a-zA-Z0-9_]{1,64}$/.test(key) || !boundedString(val, 500)) throw new InputError('Invalid personalization variable')
      variables[key] = val
    }
    return { recipientEmail: email, variables }
  })
}

async function normalizeDraft(input: unknown) {
  if (!isObject(input)) throw new InputError()
  const to = recipients(input.to, 1000)
  const cc = input.cc === undefined ? [] : recipients(input.cc, 100)
  const bcc = input.bcc === undefined ? [] : recipients(input.bcc, 100)
  const deliveryMode = input.deliveryMode === undefined ? 'standard' : input.deliveryMode
  if (deliveryMode !== 'standard' && deliveryMode !== 'private_bulk') throw new InputError('Invalid delivery mode')
  if (!to.length) throw new InputError('At least one To recipient is required')
  if (deliveryMode === 'private_bulk' && (cc.length || bcc.length)) {
    throw new InputError('Privacy-safe personalized bulk supports To recipients only; use standard mode for Cc/Bcc')
  }
  const all = [...to, ...cc, ...bcc]
  if (new Set(all.map(item => item.email)).size !== all.length) throw new InputError('Recipient addresses must be unique across To, Cc and Bcc')
  const templateId = input.templateId === undefined ? null : input.templateId
  if (templateId !== null && (typeof templateId !== 'string' || !uuidPattern.test(templateId))) throw new InputError('Invalid template')
  let template: Record<string, unknown> | null = null
  let templateVersionId: string | null = null
  if (templateId) {
    if (!db) throw new Error('Unavailable')
    const { data, error } = await db.from('corporate_mail_templates')
      .select('id,subject,html,text_body,archived').eq('id', templateId).eq('archived', false).maybeSingle()
    if (error) throw error
    if (!data) throw new InputError('Template not found or archived')
    template = data
    const { data: version, error: versionError } = await db.from('corporate_mail_template_versions')
      .select('id').eq('template_id', templateId).order('version', { ascending: false }).limit(1).maybeSingle()
    if (versionError) throw versionError
    templateVersionId = version?.id || null
  }
  const subject = input.subject === undefined ? template?.subject : input.subject
  const htmlValue = input.html === undefined ? template?.html : input.html
  const textValue = input.text_body === undefined ? template?.text_body || '' : input.text_body
  if (!boundedString(subject, 998, 1) || /[\u0000-\u001f\u007f]/.test(subject) ||
    !boundedString(htmlValue, 100000, 1) || !boundedString(textValue, 100000)) {
    throw new InputError('A subject and HTML body are required')
  }
  let fromIdentityId = input.fromIdentityId === undefined ? null : input.fromIdentityId
  if (input.fromIdentityId === undefined && db) {
    const { data: defaultIdentity, error } = await db.from('corporate_mail_identities')
      .select('id').eq('email', 'noreply@brandnest.in').not('verified_at', 'is', null).maybeSingle()
    if (error) throw error
    fromIdentityId = defaultIdentity?.id || null
  }
  const signatureId = input.signatureId === undefined ? null : input.signatureId
  for (const id of [fromIdentityId, signatureId]) if (id !== null && (typeof id !== 'string' || !uuidPattern.test(id))) throw new InputError('Invalid sender or signature')
  const emails = new Set(all.map(item => item.email))
  const personalized = personalization(input.personalization, emails)
  if (deliveryMode === 'standard' && personalized.length) {
    throw new InputError('Personalization requires privacy-safe bulk mode')
  }
  return {
    subject: subject.trim(), html: sanitizeEmailHtml(htmlValue), text_body: textValue,
    to_recipients: to, cc_recipients: cc, bcc_recipients: bcc,
    delivery_mode: deliveryMode,
    from_identity_id: fromIdentityId, signature_id: signatureId, template_id: templateId,
    template_version_id: templateVersionId, personalization: personalized,
  }
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'messages-read')) return denied(429)
    const params = request.nextUrl.searchParams
    const limit = parseLimit(params.get('limit'))
    const cursor = parseCursor(params.get('cursor'))
    const status = params.get('status')
    const validStatuses = ['draft','scheduled','queued','sending','accepted','delivered','deferred','bounced','complained','failed','cancelled','unknown']
    if (status && !validStatuses.includes(status)) throw new InputError('Invalid status')
    let query = db.from('corporate_mail_messages').select(listFields, { count: 'exact' })
      .is('deleted_at', null).order('created_at', { ascending: false }).order('id', { ascending: false }).range(cursor, cursor + limit)
    if (status) query = query.eq('status', status)
    const { data, error } = await query
    if (error) throw error
    const rows = data || []
    return json({
      items: rows.slice(0, limit),
      nextCursor: rows.length > limit ? String(cursor + limit) : null,
    })
  } catch (error) { return failure(error) }
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'message-write', 60)) return denied(429)
    const input = await readJson(request)
    const idempotencyKey = request.headers.get('idempotency-key') || ''
    if (!uuidPattern.test(idempotencyKey)) throw new InputError('A UUID Idempotency-Key header is required')
    const normalized = await normalizeDraft(input)
    const requestHash = createHash('sha256').update(JSON.stringify(normalized)).digest('hex')
    const { data: existing, error: existingError } = await db.from('corporate_mail_messages')
      .select(`${fields},request_hash`).eq('idempotency_key', idempotencyKey).maybeSingle()
    if (existingError) throw existingError
    if (existing) {
      if (existing.request_hash !== requestHash) return json({
        error: { code: 'idempotency_conflict', message: 'Idempotency-Key was already used with different content' },
      }, 409)
      return json({ message: publicMessage(existing) })
    }
    const { data, error } = await db.from('corporate_mail_messages').insert({
      ...normalized, status: 'draft', created_by: actor.id, idempotency_key: idempotencyKey, request_hash: requestHash,
    }).select(fields).single()
    if (error) {
      if (error.code === '23505') {
        const { data: duplicate } = await db.from('corporate_mail_messages').select(`${fields},request_hash`)
          .eq('idempotency_key', idempotencyKey).maybeSingle()
        if (duplicate?.request_hash === requestHash) return json({ message: publicMessage(duplicate) })
        return json({ error: { code: 'idempotency_conflict', message: 'Idempotency-Key is already in use' } }, 409)
      }
      throw error
    }
    await audit(actor.id, 'create', 'message', data.id)
    return json({ message: data }, 201)
  } catch (error) { return failure(error) }
}

export { normalizeDraft }
