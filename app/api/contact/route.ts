import { createHmac } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { recordConfirmedOutcome } from '@/app/api/analytics/_confirmed'

const bucket = 'customer-message-attachments'
const maxFileSize = 5 * 1024 * 1024
const fileTypes = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'text/plain',
])

export async function POST(request: Request) {
  if (!supabaseAdmin) {
    console.error('Contact submission unavailable: Supabase service role is not configured.')
    return NextResponse.json({ error: 'The contact form is temporarily unavailable.' }, { status: 503 })
  }

  const contentLength = Number(request.headers.get('content-length'))
  const maxRequestSize = maxFileSize + 64 * 1024
  if (Number.isFinite(contentLength) && contentLength > maxRequestSize) {
    return NextResponse.json({ error: 'Attachment must be 5 MB or smaller.' }, { status: 413 })
  }

  if (!request.body) {
    return NextResponse.json({ error: 'Invalid form submission.' }, { status: 400 })
  }
  let received = 0
  const boundedBody = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength
      if (received > maxRequestSize) {
        controller.error(new RangeError('Request too large'))
        return
      }
      controller.enqueue(chunk)
    },
  }))
  let form: FormData
  try {
    form = await new Response(boundedBody, {
      headers: { 'content-type': request.headers.get('content-type') || '' },
    }).formData()
  } catch (error) {
    if (error instanceof RangeError) {
      return NextResponse.json({ error: 'Attachment must be 5 MB or smaller.' }, { status: 413 })
    }
    return NextResponse.json({ error: 'Invalid form submission.' }, { status: 400 })
  }

  const field = (name: string) => {
    const value = form.get(name)
    return typeof value === 'string' ? value.trim() : ''
  }
  const source = field('source')
  const name = field('name')
  const email = field('email')
  const phone = field('phone')
  const company = field('company')
  const audience = field('audience')
  const service = field('service')
  const budget = field('budget')
  const deadline = field('deadline')
  const description = field('description')

  if (
    !['contact', 'wizard'].includes(source) ||
    !name || name.length > 120 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
    !description || description.length > 5000 ||
    phone.length > 50 || company.length > 200 || audience.length > 100 ||
    service.length > 200 || budget.length > 100 || deadline.length > 100
  ) {
    return NextResponse.json({ error: 'Please provide a valid name, email and project description, and check field lengths.' }, { status: 400 })
  }

  const attachment = form.get('attachment')
  let attachmentPath: string | null = null
  let attachmentName: string | null = null
  if (typeof attachment === 'string' || (attachment instanceof File && attachment.name && attachment.size === 0)) {
    return NextResponse.json({ error: 'Please choose a valid, non-empty attachment.' }, { status: 400 })
  }
  if (attachment instanceof File && attachment.size > 0) {
    if (attachment.size > maxFileSize || !fileTypes.has(attachment.type)) {
      return NextResponse.json({ error: 'Use a PDF, Word document, PNG, JPEG or text file of 5 MB or less.' }, { status: 400 })
    }
    attachmentName = attachment.name.replace(/[^\w.\- ]/g, '_').slice(0, 150) || 'attachment'
    attachmentPath = crypto.randomUUID()
    const { error } = await supabaseAdmin.storage.from(bucket).upload(attachmentPath, attachment, {
      contentType: attachment.type,
      upsert: false,
    })
    if (error) {
      console.error('Contact attachment upload failed:', error.message)
      return NextResponse.json({ error: 'Unable to save the attachment. Please try again.' }, { status: 500 })
    }
  }

  const { data: savedMessage, error } = await supabaseAdmin.from('customer_messages').insert({
    source, name, email, phone, company, audience, service, budget, deadline, description,
    attachment_path: attachmentPath,
    attachment_name: attachmentName,
  }).select('id').single()

  if (error) {
    console.error('Contact message insert failed:', error.message)
    if (attachmentPath) {
      const { error: cleanupError } = await supabaseAdmin.storage.from(bucket).remove([attachmentPath])
      if (cleanupError) console.error('Contact attachment cleanup failed:', cleanupError.message)
    }
    return NextResponse.json({ error: 'Unable to save your message. Please try again.' }, { status: 500 })
  }

  if (source === 'contact' && savedMessage?.id) {
    try {
      const ip = process.env.VERCEL === '1' ? request.headers.get('x-real-ip') : null
      const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
      if (ip && secret) {
        const bucket = createHmac('sha256', secret).update(`contact-automation:${ip}`).digest('hex')
        const { data: allowed, error: limitError } = await supabaseAdmin.rpc('corporate_mail_allow_request', {
          p_bucket: bucket, p_limit: 3, p_window_seconds: 300,
        })
        if (limitError) {
          console.error('Contact automation rate-limit check failed.')
        } else if (allowed === true) {
          const { error: automationError } = await supabaseAdmin.rpc('corporate_mail_trigger_contact_automation', {
            p_source_message_id: savedMessage.id,
          })
          if (automationError) console.error('Contact automation enqueue failed.')
        } else if (allowed !== false) {
          console.error('Contact automation rate-limit check returned an invalid result.')
        }
      } else console.error('Contact automation skipped: trusted rate-limit configuration unavailable.')
    } catch {
      console.error('Contact automation enqueue failed.')
    }
  }

  await recordConfirmedOutcome(request, source === 'wizard' ? 'contact-wizard' : 'contact')
  return NextResponse.json({ success: true }, { status: 201 })
}
