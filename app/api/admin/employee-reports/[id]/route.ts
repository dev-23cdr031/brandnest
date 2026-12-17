import { NextRequest } from 'next/server'
import { uuidPattern, validateStatus } from '@/lib/employee-reports/core'
import { allowRequest, authenticate, db, error, failure, json, readJson, sameOrigin } from '@/lib/employee-reports/server'

export const runtime = 'nodejs'

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    if (!sameOrigin(request)) return error('invalid_origin', 403)
    const actor = await authenticate(request)
    if (!actor) return error('unauthorized', 401)
    if (!actor.isAdmin) return error('forbidden', 403)
    if (!db) throw new Error('Unavailable')
    const { id } = await context.params
    if (!uuidPattern.test(id)) return error('not_found', 404)

    const status = validateStatus(await readJson(request))
    if (!await allowRequest(actor.id, 'admin-status', 120, 3600)) return error('rate_limited', 429)

    const { data, error: updateError } = await db
      .from('employee_reports')
      .update({ status })
      .eq('id', id)
      .select('id,status,updated_at')
      .maybeSingle()
    if (updateError) throw updateError
    if (!data) return error('not_found', 404, 'Report not found.')
    return json({ report: { id: data.id, status: data.status, updatedAt: data.updated_at } })
  } catch (cause) {
    return failure(cause)
  }
}
