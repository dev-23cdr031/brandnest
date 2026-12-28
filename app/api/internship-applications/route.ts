import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import {
  InternshipApplicationValidationError,
  validateInternshipApplication,
} from '@/lib/internship-application-validation'
import {
  internshipConfirmationHtml,
  internshipConfirmationSubject,
  internshipConfirmationText,
} from '@/lib/internship-confirmation-email'

const from = process.env.ORDER_EMAIL_FROM || 'Brandnest <noreply@brandnest.in>'

export async function POST(request: Request) {
  if (!supabaseAdmin) {
    console.error('Internship applications unavailable: Supabase service role is not configured.')
    return NextResponse.json(
      { error: 'Applications are temporarily unavailable. Please try again later.' },
      { status: 503 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid application submission.' }, { status: 400 })
  }

  let application
  try {
    application = validateInternshipApplication(body)
  } catch (error) {
    if (error instanceof InternshipApplicationValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    throw error
  }

  const { data: saved, error } = await supabaseAdmin
    .from('internship_applications')
    .insert({
      full_name: application.fullName,
      email: application.email,
      phone: application.phone,
      college_institute: application.college,
      education_area: application.educationArea,
      city: application.city || null,
      goals_notes: application.goals,
      status: 'New',
    })
    .select('id')
    .single()

  if (error || !saved) {
    console.error('Internship application insert failed:', error?.message)
    return NextResponse.json(
      { error: 'Unable to save your application. Please try again.' },
      { status: 500 },
    )
  }

  const referenceId = `BN-INTERN-${String(saved.id).slice(0, 8).toUpperCase()}`
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.error('Internship confirmation email skipped: RESEND_API_KEY is not set.')
    return NextResponse.json({ success: true, referenceId, emailSent: false }, { status: 201 })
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
        to: [application.email],
        subject: internshipConfirmationSubject(),
        html: internshipConfirmationHtml({ fullName: application.fullName, referenceId }),
        text: internshipConfirmationText({ fullName: application.fullName, referenceId }),
        attachments: [
          {
            filename: 'brandnest-logo.png',
            content: (await readFile(join(process.cwd(), 'public', 'brandnest-logo.png'))).toString('base64'),
            content_type: 'image/png',
            content_id: 'brandnest-logo',
          },
        ],
      }),
    })
    if (!res.ok) {
      console.error('Internship confirmation email failed:', res.status, await res.text())
      return NextResponse.json({ success: true, referenceId, emailSent: false }, { status: 201 })
    }
  } catch (error) {
    console.error('Internship confirmation email failed:', error)
    return NextResponse.json({ success: true, referenceId, emailSent: false }, { status: 201 })
  }

  return NextResponse.json({ success: true, referenceId, emailSent: true }, { status: 201 })
}
