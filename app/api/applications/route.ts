import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { recordConfirmedOutcome } from '@/app/api/analytics/_confirmed'
import {
  applicationConfirmationHtml,
  applicationConfirmationSubject,
  applicationConfirmationText,
} from '@/lib/application-confirmation-email'

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.brandnest.in').replace(/\/$/, '')
const from = process.env.ORDER_EMAIL_FROM || 'Brandnest <noreply@brandnest.in>'

const recentByIp = new Map<string, number[]>()
const windowMs = 10 * 60 * 1000
const maxPerWindow = 5

function rateLimited(ip: string) {
  const now = Date.now()
  const hits = (recentByIp.get(ip) ?? []).filter((t) => now - t < windowMs)
  hits.push(now)
  recentByIp.set(ip, hits)
  return hits.length > maxPerWindow
}

export async function POST(request: Request) {
  if (!supabaseAdmin) {
    console.error('Application submission unavailable: Supabase service role is not configured.')
    return NextResponse.json({ error: 'Applications are temporarily unavailable.' }, { status: 503 })
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (rateLimited(ip)) {
    return NextResponse.json({ error: 'Too many applications. Please try again later.' }, { status: 429 })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid application.' }, { status: 400 })
  }

  const field = (key: string, max = 500) => {
    const value = typeof body[key] === 'string' ? (body[key] as string).trim() : ''
    return value.slice(0, max)
  }

  const fullName = field('fullName', 120)
  const email = field('email', 254)
  if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Please check your name and email.' }, { status: 400 })
  }

  let userId: string | null = null
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (token) {
    const { data } = await supabaseAdmin.auth.getUser(token)
    userId = data.user?.id ?? null
  }

  const row: Record<string, unknown> = {
    full_name: fullName,
    email,
    phone: field('phone', 50),
    college_company: field('college', 200),
    qualification: field('qualification', 100),
    graduation_year: field('graduationYear', 10),
    position: field('position', 200),
    job_type: field('jobType', 50) || 'Full-time',
    experience_level: field('experienceLevel', 50) || 'Fresher',
    years_experience: field('yearsExperience', 20) || '0',
    skills: field('skills', 2000),
    portfolio_url: field('portfolio', 500),
    github_url: field('github', 500),
    linkedin_url: field('linkedin', 500),
    resume_url: field('resume', 500),
    work_location: field('workLocation', 100) || 'Remote',
    available_from: field('availableFrom', 20) || null,
    cover_letter: field('coverLetter', 5000),
    heard_from: field('heardFrom', 100),
    status: 'New',
    user_id: userId,
  }

  const { data: saved, error } = await supabaseAdmin
    .from('job_applications')
    .insert(row)
    .select('id')
    .single()

  if (error || !saved) {
    console.error('Application insert failed:', error?.message)
    return NextResponse.json({ error: error?.message || 'Unable to submit your application.' }, { status: 500 })
  }

  const referenceId = `BRN-${(saved.id as string).slice(0, 8).toUpperCase()}`

  await recordConfirmedOutcome(request, 'application')

  // The application is saved at this point; an email problem must not fail it.
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.error('Application confirmation email skipped: RESEND_API_KEY is not set.')
    return NextResponse.json({ success: true, referenceId, emailSent: false }, { status: 201 })
  }

  const emailData = {
    fullName,
    position: row.position as string,
    jobType: row.job_type as string,
    workLocation: row.work_location as string,
    experienceLevel: row.experience_level as string,
    referenceId,
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [email],
        subject: applicationConfirmationSubject(emailData.position),
        html: applicationConfirmationHtml(emailData, siteUrl),
        text: applicationConfirmationText(emailData),
      }),
    })
    if (!res.ok) {
      console.error('Application confirmation email failed:', res.status, await res.text())
      return NextResponse.json({ success: true, referenceId, emailSent: false }, { status: 201 })
    }
  } catch (err) {
    console.error('Application confirmation email failed:', err)
    return NextResponse.json({ success: true, referenceId, emailSent: false }, { status: 201 })
  }

  return NextResponse.json({ success: true, referenceId, emailSent: true }, { status: 201 })
}
