import { NextRequest } from 'next/server'
import {
  allowRequest, audit, db, denied, failure, InputError, isObject, json,
  readJson, requireAdmin, sameOrigin, uuidPattern,
} from '@/lib/corporate-mail/server'

async function verifiedSender(email: string) {
  const key = process.env.RESEND_API_KEY
  if (!key) throw new Error('Resend is unavailable')
  const response = await fetch('https://api.resend.com/domains', {
    headers: { Authorization: `Bearer ${key}` }, cache: 'no-store',
  })
  if (!response.ok) throw new Error('Could not verify sender domain')
  const result = await response.json() as { data?: Array<{ name?: string; status?: string }> }
  const domain = email.split('@')[1]?.toLowerCase()
  return (result.data || []).some(item => item.name?.toLowerCase() === domain && item.status === 'verified')
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'automation-read')) return denied(429)
    const { data: automation, error } = await db.from('corporate_mail_automations')
      .select('id,trigger_key,enabled,template_id,from_identity_id,updated_at').eq('trigger_key', 'contact_submitted').single()
    if (error) throw error
    const { data: runs, error: runsError } = await db.from('corporate_mail_automation_runs')
      .select('id,status,error_code,created_at,updated_at').eq('automation_id', automation.id)
      .order('created_at', { ascending: false }).limit(25)
    if (runsError) throw runsError
    return json({ automation, runs: runs || [] })
  } catch (error) { return failure(error) }
}

export async function PATCH(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'automation-write', 20)) return denied(429)
    const input = await readJson(request, 4096)
    if (!isObject(input) || typeof input.enabled !== 'boolean') throw new InputError()
    const { data: current, error: currentError } = await db.from('corporate_mail_automations')
      .select('id,template_id,from_identity_id').eq('trigger_key', 'contact_submitted').single()
    if (currentError) throw currentError
    const templateId = input.templateId === undefined ? current.template_id : input.templateId
    const fromIdentityId = input.fromIdentityId === undefined ? current.from_identity_id : input.fromIdentityId
    if (templateId !== null && (typeof templateId !== 'string' || !uuidPattern.test(templateId))) throw new InputError('Invalid template')
    if (fromIdentityId !== null && (typeof fromIdentityId !== 'string' || !uuidPattern.test(fromIdentityId))) throw new InputError('Invalid sender')

    if (input.enabled) {
      if (!templateId || !fromIdentityId) throw new InputError('Choose a non-sensitive template and verified sender before enabling')
      const { data: template, error: templateError } = await db.from('corporate_mail_templates')
        .select('id,sensitive,archived').eq('id', templateId).maybeSingle()
      if (templateError) throw templateError
      if (!template || template.sensitive || template.archived) {
        throw new InputError('Automation requires an active non-sensitive template')
      }
      const { data: sender, error: senderError } = await db.from('corporate_mail_identities')
        .select('id,email,verified_at').eq('id', fromIdentityId).maybeSingle()
      if (senderError) throw senderError
      if (!sender?.verified_at || !(await verifiedSender(sender.email))) {
        throw new InputError('Automation requires a sender whose domain is currently verified by Resend')
      }
    }

    const { data, error } = await db.from('corporate_mail_automations').update({
      enabled: input.enabled,
      template_id: templateId,
      from_identity_id: fromIdentityId,
      updated_by: actor.id,
      updated_at: new Date().toISOString(),
    }).eq('id', current.id)
      .select('id,trigger_key,enabled,template_id,from_identity_id,updated_at').single()
    if (error) throw error
    await audit(actor.id, 'configure', 'automation', data.id, { enabled: data.enabled })
    return json({ automation: data })
  } catch (error) { return failure(error) }
}
