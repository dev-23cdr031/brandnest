import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import {
  TrainingEnrollmentValidationError,
  validateTrainingEnrollment,
} from '@/lib/training-enrollment-validation'
import {
  trainingConfirmationHtml,
  trainingConfirmationSubject,
  trainingConfirmationText,
} from '@/lib/training-confirmation-email'

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.brandnest.in').replace(/\/$/, '')
const from = process.env.ORDER_EMAIL_FROM || 'Brandnest <noreply@brandnest.in>'

const recentByIp = new Map<string, number[]>()
const windowMs = 10 * 60 * 1000
const maxPerWindow = 5

function rateLimited(ip: string) {
  const now = Date.now()
  const hits = (recentByIp.get(ip) ?? []).filter((timestamp) => now - timestamp < windowMs)
  hits.push(now)
  recentByIp.set(ip, hits)
  return hits.length > maxPerWindow
}

export async function POST(request: Request) {
  if (!supabaseAdmin) {
    console.error('Training enrollment unavailable: Supabase service role is not configured.')
    return NextResponse.json(
      { error: 'Enrollment is temporarily unavailable. Please try again later.' },
      { status: 503 },
    )
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: 'Too many enrollment requests. Please try again later.' },
      { status: 429 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid enrollment submission.' }, { status: 400 })
  }

  let enrollment
  try {
    enrollment = validateTrainingEnrollment(body)
  } catch (error) {
    if (error instanceof TrainingEnrollmentValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    throw error
  }

  const { data: saved, error } = await supabaseAdmin
    .from('training_enrollments')
    .insert({
      full_name: enrollment.fullName,
      email: enrollment.email,
      phone: enrollment.phone,
      college_institute: enrollment.college,
      education_area: enrollment.educationArea,
      training_focus: enrollment.trainingFocus,
      attendance_mode: enrollment.mode,
      preferred_city: enrollment.preferredCity || null,
      goals_notes: enrollment.goals,
      status: 'New',
    })
    .select('id')
    .single()

  if (error || !saved) {
    console.error('Training enrollment insert failed:', error?.message)
    return NextResponse.json(
      { error: 'Unable to save your enrollment. Please try again.' },
      { status: 500 },
    )
  }

  const referenceId = `BN-IPT-${String(saved.id).slice(0, 8).toUpperCase()}`
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.error('Training confirmation email skipped: RESEND_API_KEY is not set.')
    return NextResponse.json({ success: true, referenceId, emailSent: false }, { status: 201 })
  }

  const emailData = {
    fullName: enrollment.fullName,
    referenceId,
    trainingFocus: enrollment.trainingFocus,
    attendanceMode: enrollment.mode,
    preferredCity: enrollment.preferredCity || 'Not specified',
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [enrollment.email],
        subject: trainingConfirmationSubject(),
        html: trainingConfirmationHtml(emailData, siteUrl),
        text: trainingConfirmationText(emailData),
      }),
    })
    if (!res.ok) {
      console.error('Training confirmation email failed:', res.status, await res.text())
      return NextResponse.json({ success: true, referenceId, emailSent: false }, { status: 201 })
    }
  } catch (error) {
    console.error('Training confirmation email failed:', error)
    return NextResponse.json({ success: true, referenceId, emailSent: false }, { status: 201 })
  }

  return NextResponse.json({ success: true, referenceId, emailSent: true }, { status: 201 })
}
