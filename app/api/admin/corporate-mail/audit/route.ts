import { NextRequest } from 'next/server'
import { allowRequest, db, denied, failure, json, parseCursor, parseLimit, requireAdmin } from '@/lib/corporate-mail/server'

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'audit-read')) return denied(429)
    const limit = parseLimit(request.nextUrl.searchParams.get('limit'))
    const cursor = parseCursor(request.nextUrl.searchParams.get('cursor'))
    const { data, error } = await db.from('corporate_mail_audit')
      .select('id,happened_at,actor_id,action,entity,entity_id,metadata')
      .order('id', { ascending: false }).range(cursor, cursor + limit)
    if (error) throw error
    const rows = data || []
    return json({ items: rows.slice(0, limit), nextCursor: rows.length > limit ? String(cursor + limit) : null })
  } catch (error) { return failure(error) }
}
