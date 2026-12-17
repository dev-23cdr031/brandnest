import { NextRequest } from 'next/server'
import { parseAdminFilters } from '@/lib/employee-reports/core'
import { allowRequest, authenticate, db, error, failure, json } from '@/lib/employee-reports/server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  try {
    const actor = await authenticate(request)
    if (!actor) return error('unauthorized', 401)
    if (!actor.isAdmin) return error('forbidden', 403)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, 'admin-list', 120, 3600)) return error('rate_limited', 429)

    const filters = parseAdminFilters(new URL(request.url).searchParams)
    let query = db
      .from('employee_reports')
      .select(
        'id,target_employee_id,reporter_email,categories,reason,description,incident_date,status,created_at,updated_at,reported_employee:employee_directory!employee_reports_target_employee_id_fkey(employee_id,display_name,position,department)',
        { count: 'exact' },
      )
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range((filters.page - 1) * filters.pageSize, filters.page * filters.pageSize - 1)

    if (filters.employeeId) query = query.eq('target_employee_id', filters.employeeId)
    if (filters.category) query = query.contains('categories', [filters.category])
    if (filters.status) query = query.eq('status', filters.status)

    const { data, error: queryError, count } = await query
    if (queryError) throw queryError
    const items = (data || []).map((row: Record<string, unknown>) => {
      const employee = row.reported_employee as Record<string, unknown> | null
      return {
        id: row.id,
        targetEmployeeId: row.target_employee_id,
        reportedEmployee: employee ? {
          employeeId: employee.employee_id,
          name: employee.display_name,
          position: employee.position,
          department: employee.department,
        } : null,
        submitterEmail: row.reporter_email,
        categories: row.categories,
        reason: row.reason,
        description: row.description,
        incidentDate: row.incident_date,
        status: row.status,
        submittedAt: row.created_at,
        updatedAt: row.updated_at,
      }
    })
    return json({
      items,
      page: filters.page,
      pageSize: filters.pageSize,
      total: count ?? 0,
    })
  } catch (cause) {
    return failure(cause)
  }
}
