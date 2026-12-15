import { NextRequest } from 'next/server'
import { isObject, roomIdPattern, verifyJaasSignature } from '@/lib/meet/core'
import { db, error, failure, json, rate, readBody } from '@/lib/meet/server'

export const runtime = 'nodejs'
export async function POST(request: NextRequest) {
  try {
    const secret = process.env.JAAS_WEBHOOK_SECRET
    const appId = process.env.JAAS_APP_ID
    if (!secret || !appId || !db) throw new Error('Unavailable')
    if (!await rate('meet-webhook-global', 600)) return error('rate_limited', 429)
    const body = await readBody(request)
    if (!verifyJaasSignature(body, request.headers.get('x-jaas-signature'), secret)) return error('unauthorized', 401)
    let payload: unknown
    try { payload = JSON.parse(body) } catch { return error('invalid_request', 400) }
    if (!isObject(payload) || typeof payload.fqn !== 'string' || !payload.fqn.startsWith(`${appId}/`)) return error('not_found', 404)
    const room = payload.fqn.slice(appId.length + 1)
    if (!roomIdPattern.test(room)) return error('not_found', 404)
    const { data, error: dbError } = await db.from('bnm_meetings').select('id').eq('id', room).eq('status', 'scheduled').maybeSingle()
    if (dbError) throw dbError
    if (!data) return error('not_found', 404)
    return json({ lobbyEnabled: true, lobbyType: 'WAIT_FOR_APPROVAL' })
  } catch (e) { return failure(e) }
}
