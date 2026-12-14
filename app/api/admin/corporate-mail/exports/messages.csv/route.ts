import { NextRequest, NextResponse } from 'next/server'
import { allowRequest, db, denied, failure, requireAdmin } from '@/lib/corporate-mail/server'

function csvCell(value: unknown) {
  let text = typeof value === 'string' ? value : String(value ?? '')
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'export', 5)) return denied(429)
    const { data, error } = await db.from('corporate_mail_messages')
      .select('id,subject,to_recipients,cc_recipients,bcc_recipients,status,scheduled_at,created_at,updated_at')
      .is('deleted_at', null).order('created_at', { ascending: false }).limit(5000)
    if (error) throw error
    const headers = ['id','subject','to','cc','bcc','status','scheduled_at','created_at','updated_at']
    const rows = (data || []).map(message => [
      message.id, message.subject,
      (message.to_recipients || []).map((r: { email: string }) => r.email).join(';'),
      (message.cc_recipients || []).map((r: { email: string }) => r.email).join(';'),
      (message.bcc_recipients || []).map((r: { email: string }) => r.email).join(';'),
      message.status, message.scheduled_at, message.created_at, message.updated_at,
    ])
    const content = [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')
    return new NextResponse(content, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="corporate-mail-export.csv"',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) { return failure(error) }
}
