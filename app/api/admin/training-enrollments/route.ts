import { NextRequest } from 'next/server'
import { admin, db, denied, json, sameOrigin, uuid } from '@/app/api/analytics/_shared'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  try {
    if (!await admin(request)) return denied(403)
    if (!db) throw new Error('Unavailable')

    const { data, error } = await db
      .from('training_enrollments')
      .select('id,created_at,full_name,email,phone,college_institute,education_area,training_focus,attendance_mode,preferred_city,goals_notes,status')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })

    if (error) throw error

    const applications = (data || []).map((row: Record<string, unknown>) => ({
      id: row.id,
      submittedAt: row.created_at,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      collegeInstitute: row.college_institute,
      educationArea: row.education_area,
      trainingFocus: row.training_focus,
      attendanceMode: row.attendance_mode,
      preferredCity: typeof row.preferred_city === 'string' ? row.preferred_city : null,
      goalsNotes: row.goals_notes,
      status: row.status,
    }))

    return json({ applications })
  } catch (error) {
    console.error('Training applications could not be loaded:', error)
    return json({ error: 'Training applications are temporarily unavailable.' }, 503)
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied(403)
    if (!await admin(request)) return denied(403)
    if (!db) throw new Error('Unavailable')

    const id = request.nextUrl.searchParams.get('id')
    if (!id || !uuid.test(id)) return json({ error: 'A valid training application ID is required.' }, 400)

    const { data, error } = await db
      .from('training_enrollments')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle()

    if (error) throw error
    if (!data) return json({ error: 'Training application not found.' }, 404)

    return json({ deleted: true, id })
  } catch (error) {
    console.error('Training application could not be deleted:', error)
    return json({ error: 'The training application could not be deleted.' }, 503)
  }
}
