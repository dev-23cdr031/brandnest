import { NextRequest } from 'next/server'
import { eligibleTargets } from '@/lib/employee-reports/core'
import { authenticate, db, error, failure, json } from '@/lib/employee-reports/server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  try {
    const actor = await authenticate(request)
    if (!actor) return error('unauthorized', 401)
    if (!db) throw new Error('Unavailable')

    const { data, error: queryError } = await db
      .from('employee_directory')
      .select('employee_id,display_name,position,department,display_order,reportable')
      .eq('reportable', true)
      .order('display_order', { ascending: true })
    if (queryError) throw queryError

    return json({ targets: eligibleTargets(data) })
  } catch (cause) {
    return failure(cause)
  }
}
