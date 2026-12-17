import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { NON_REPORTABLE_EMPLOYEE_IDS, validateSubmission } from '@/lib/employee-reports/core'
import { allowRequest, authenticate, db, error, failure, InputError, json, readJson, sameOrigin } from '@/lib/employee-reports/server'

export const runtime = 'nodejs'

function requestHash(input: ReturnType<typeof validateSubmission>) {
  const { idempotencyKey: _idempotencyKey, ...content } = input
  return createHash('sha256').update(JSON.stringify(content)).digest('hex')
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return error('invalid_origin', 403)
    const actor = await authenticate(request)
    if (!actor) return error('unauthorized', 401)
    if (!db) throw new Error('Unavailable')

    const input = validateSubmission(await readJson(request))
    if (NON_REPORTABLE_EMPLOYEE_IDS.has(input.targetEmployeeId)) {
      throw new InputError('Please choose an eligible employee.')
    }

    const { data: target, error: targetError } = await db
      .from('employee_directory')
      .select('employee_id')
      .eq('employee_id', input.targetEmployeeId)
      .eq('reportable', true)
      .maybeSingle()
    if (targetError) throw targetError
    if (!target) return error('target_unavailable', 404, 'That employee is not available for reporting.')

    const fingerprint = requestHash(input)
    const { data: previous, error: previousError } = await db
      .from('employee_reports')
      .select('id,status,request_hash')
      .eq('reporter_id', actor.id)
      .eq('idempotency_key', input.idempotencyKey)
      .maybeSingle()
    if (previousError) throw previousError
    if (previous) {
      if (previous.request_hash !== fingerprint) {
        return error('idempotency_conflict', 409, 'This submission key was already used for different report details.')
      }
      return json({ success: true, duplicate: true, report: { id: previous.id, status: previous.status } })
    }

    if (!await allowRequest(actor.id, 'submit', 5, 3600)) return error('rate_limited', 429)

    const { data: created, error: insertError } = await db
      .from('employee_reports')
      .insert({
        reporter_id: actor.id,
        reporter_email: actor.email,
        target_employee_id: input.targetEmployeeId,
        categories: input.categories,
        reason: input.reason,
        description: input.description,
        incident_date: input.incidentDate,
        idempotency_key: input.idempotencyKey,
        request_hash: fingerprint,
      })
      .select('id,status')
      .single()

    if (insertError?.code === '23505') {
      const { data: duplicate, error: duplicateError } = await db
        .from('employee_reports')
        .select('id,status,request_hash')
        .eq('reporter_id', actor.id)
        .eq('idempotency_key', input.idempotencyKey)
        .maybeSingle()
      if (duplicateError) throw duplicateError
      if (duplicate?.request_hash === fingerprint) {
        return json({ success: true, duplicate: true, report: { id: duplicate.id, status: duplicate.status } })
      }
      if (duplicate) return error('idempotency_conflict', 409)
    }
    if (insertError) throw insertError
    if (!created) throw new Error('Report insert did not return a row')

    return json({ success: true, duplicate: false, report: created }, 201)
  } catch (cause) {
    return failure(cause)
  }
}
