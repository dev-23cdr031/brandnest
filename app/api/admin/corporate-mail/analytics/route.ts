import { NextRequest } from 'next/server'
import { allowRequest, db, denied, failure, InputError, json, requireAdmin } from '@/lib/corporate-mail/server'

function day(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InputError('from and to must be YYYY-MM-DD')
  const parsed = new Date(`${value}T00:00:00.000Z`)
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new InputError('Invalid date')
  return parsed
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'analytics-read')) return denied(429)
    const from = day(request.nextUrl.searchParams.get('from'))
    const to = day(request.nextUrl.searchParams.get('to'))
    if (to < from || to.getTime() - from.getTime() > 89 * 86400_000) throw new InputError('Date range may not exceed 90 days')
    const statuses = ['draft','scheduled','queued','sending','accepted','delivered','deferred','bounced','complained','failed','cancelled','unknown']
    const deliveryStatuses = ['queued','sending','accepted','delivered','deferred','bounced','complained','failed','cancelled','unknown']
    const end = new Date(to.getTime() + 86400_000).toISOString()
    const messageCountQuery = (status?: string) => {
      let query = db!.from('corporate_mail_messages').select('id', { count: 'exact', head: true })
        .is('deleted_at', null).gte('created_at', from.toISOString()).lt('created_at', end)
      if (status) query = query.eq('status', status)
      return query
    }
    const deliveryCountQuery = (status?: string) => {
      let query = db!.from('corporate_mail_deliveries').select('id', { count: 'exact', head: true })
        .gte('created_at', from.toISOString()).lt('created_at', end)
      if (status) query = query.eq('status', status)
      return query
    }
    const [results, deliveryResults] = await Promise.all([
      Promise.all([messageCountQuery(), ...statuses.map(status => messageCountQuery(status))]),
      Promise.all([deliveryCountQuery(), ...deliveryStatuses.map(status => deliveryCountQuery(status))]),
    ])
    if (results.some(result => result.error)) throw new Error('Analytics query failed')
    if (deliveryResults.some(result => result.error)) throw new Error('Analytics query failed')
    const total = results[0].count || 0
    const counts = new Map(statuses.map((status, index) => [status, results[index + 1].count || 0]))
    const byStatus = statuses.map(status => ({ status, count: counts.get(status) || 0 }))
    const deliveryTotal = deliveryResults[0].count || 0
    const deliveryCounts = new Map(deliveryStatuses.map((status, index) => [status, deliveryResults[index + 1].count || 0]))
    const deliveriesByStatus = deliveryStatuses.map(status => ({ status, count: deliveryCounts.get(status) || 0 }))
    const count = (status: string) => counts.get(status) || 0
    const deliveryCount = (status: string) => deliveryCounts.get(status) || 0
    return json({
      from: from.toISOString().slice(0, 10),
      to: to.toISOString().slice(0, 10),
      generatedAt: new Date().toISOString(),
      totals: {
        total,
        accepted: count('accepted'),
        delivered: count('delivered'),
        bounced: count('bounced') + count('complained'),
        failed: count('failed'),
        unknown: count('unknown'),
      },
      byStatus,
      deliveryTotals: {
        total: deliveryTotal,
        accepted: deliveryCount('accepted'),
        delivered: deliveryCount('delivered'),
        bounced: deliveryCount('bounced') + deliveryCount('complained'),
        failed: deliveryCount('failed'),
        unknown: deliveryCount('unknown'),
      },
      deliveriesByStatus,
    })
  } catch (error) { return failure(error) }
}
