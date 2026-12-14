import { NextRequest } from 'next/server'
import { audit, allowRequest, boundedString, db, denied, failure, InputError, isObject, json, parseCursor, parseLimit, readJson, requireAdmin, sameOrigin, validEmail } from '@/lib/corporate-mail/server'

const sources = ['crm_clients', 'orders', 'hr_candidates', 'customer_messages', 'manual'] as const
type Source = typeof sources[number]
type Contact = { id: string; name: string; email: string; source: Source; created_at: string }

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'contacts-read')) return denied(429)
    const params = request.nextUrl.searchParams
    const sourceFilter = params.get('source') || ''
    if (sourceFilter && !(sources as readonly string[]).includes(sourceFilter)) throw new InputError('Invalid source')
    const limit = parseLimit(params.get('limit'))
    const cursor = parseCursor(params.get('cursor'))
    if (cursor > 5000) throw new InputError('Cursor is out of range')

    const config: Array<{ source: Source; name: string; email: string }> = [
      { source: 'crm_clients', name: 'client_name', email: 'client_email' },
      { source: 'orders', name: 'name', email: 'email' },
      { source: 'hr_candidates', name: 'candidate_name', email: 'candidate_email' },
      { source: 'customer_messages', name: 'name', email: 'email' },
      { source: 'manual', name: 'name', email: 'email' },
    ]
    const chosen = config.filter(item => !sourceFilter || item.source === sourceFilter)
    const results = await Promise.all(chosen.map(async item => {
      let data: unknown[] | null
      let error: unknown
      switch (item.source) {
        case 'crm_clients': {
          const result = await db!.from('crm_clients').select('id,client_name,client_email,created_at').order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, cursor + limit)
          data = result.data
          error = result.error
          break
        }
        case 'orders': {
          const result = await db!.from('orders').select('id,name,email,created_at').order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, cursor + limit)
          data = result.data
          error = result.error
          break
        }
        case 'hr_candidates': {
          const result = await db!.from('hr_candidates').select('id,candidate_name,candidate_email,created_at').order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, cursor + limit)
          data = result.data
          error = result.error
          break
        }
        case 'customer_messages': {
          const result = await db!.from('customer_messages').select('id,name,email,created_at').order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, cursor + limit)
          data = result.data
          error = result.error
          break
        }
        default: {
          const result = await db!.from('corporate_mail_contacts').select('id,name,email,created_at').order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, cursor + limit)
          data = result.data
          error = result.error
        }
      }
      if (error) throw error
      return (data || []).flatMap(value => {
        const row = value as unknown as Record<string, unknown>
        const email = row[item.email]
        const name = row[item.name]
        if (!validEmail(email)) return []
        return [{
          id: String(row.id), name: typeof name === 'string' ? name : '',
          email: email.trim().toLowerCase(), source: item.source,
          created_at: typeof row.created_at === 'string' ? row.created_at : '',
        } satisfies Contact]
      })
    }))
    const all = results.flat().sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
    const items = all.slice(0, limit)
    return json({ items, nextCursor: all.length > limit ? String(cursor + limit) : null })
  } catch (error) { return failure(error) }
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'contact-write', 30)) return denied(429)
    const input = await readJson(request, 2048)
    if (!isObject(input) || !validEmail(input.email) || input.source !== 'manual' ||
      (input.name !== undefined && !boundedString(input.name, 120))) throw new InputError()
    const { data, error } = await db.from('corporate_mail_contacts').upsert({
      email: input.email.trim().toLowerCase(),
      name: typeof input.name === 'string' ? input.name.trim() : '',
      source: input.source.trim(), created_by: actor.id,
    }, { onConflict: 'email,source' }).select('id,name,email,source,created_at').single()
    if (error) throw error
    await audit(actor.id, 'upsert', 'contact', data.id)
    return json({ contact: { ...data, source: 'manual' } }, 201)
  } catch (error) { return failure(error) }
}
