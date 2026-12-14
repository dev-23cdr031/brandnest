import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { recordConfirmedOutcome } from '@/app/api/analytics/_confirmed'
import {
  orderConfirmationHtml,
  orderConfirmationSubject,
  orderConfirmationText,
} from '@/lib/order-confirmation-email'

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
    console.error('Order submission unavailable: Supabase service role is not configured.')
    return NextResponse.json({ error: 'Orders are temporarily unavailable.' }, { status: 503 })
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (rateLimited(ip)) {
    return NextResponse.json({ error: 'Too many orders. Please try again later.' }, { status: 429 })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid order.' }, { status: 400 })
  }

  const field = (key: string) => (typeof body[key] === 'string' ? (body[key] as string).trim() : '')
  const order = {
    service: field('service'),
    price: field('price'),
    name: field('name'),
    company: field('company'),
    email: field('email'),
    phone: field('phone'),
    budget: field('budget'),
    details: field('details'),
  }

  if (
    !order.service || order.service.length > 200 ||
    !order.price || order.price.length > 100 ||
    !order.name || order.name.length > 120 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.email) || order.email.length > 254 ||
    !order.phone || order.phone.length > 50 ||
    !order.details || order.details.length > 5000 ||
    order.company.length > 200 || order.budget.length > 100
  ) {
    return NextResponse.json({ error: 'Please check your details and try again.' }, { status: 400 })
  }

  let userId: string | null = null
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (token) {
    const { data } = await supabaseAdmin.auth.getUser(token)
    userId = data.user?.id ?? null
  }

  const { data: saved, error } = await supabaseAdmin
    .from('orders')
    .insert({ ...order, status: 'New', user_id: userId })
    .select('id')
    .single()

  if (error || !saved) {
    console.error('Order insert failed:', error?.message)
    return NextResponse.json({ error: 'Unable to place your order. Please try again.' }, { status: 500 })
  }

  await recordConfirmedOutcome(request, 'order')

  // The order is saved at this point; an email problem must not fail it.
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.error('Order confirmation email skipped: RESEND_API_KEY is not set.')
    return NextResponse.json({ success: true, emailSent: false }, { status: 201 })
  }

  const emailData = { ...order, orderId: saved.id as string }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [order.email],
        subject: orderConfirmationSubject(order.service),
        html: orderConfirmationHtml(emailData, siteUrl),
        text: orderConfirmationText(emailData),
      }),
    })
    if (!res.ok) {
      console.error('Order confirmation email failed:', res.status, await res.text())
      return NextResponse.json({ success: true, emailSent: false }, { status: 201 })
    }
  } catch (err) {
    console.error('Order confirmation email failed:', err)
    return NextResponse.json({ success: true, emailSent: false }, { status: 201 })
  }

  return NextResponse.json({ success: true, emailSent: true }, { status: 201 })
}
