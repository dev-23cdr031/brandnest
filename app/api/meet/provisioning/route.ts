import { createHash, timingSafeEqual } from 'node:crypto'
import { NextRequest } from 'next/server'
import { isObject, roomIdPattern } from '@/lib/meet/core'
import { db, error, failure, json, rate, readJson } from '@/lib/meet/server'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const secret = process.env.JAAS_PROVISIONING_SECRET
    const appId = process.env.JAAS_APP_ID
    if (!secret || !secret.trim() || !appId) throw new Error('Provisioning is not configured')

    const authorization = request.headers.get('authorization')
    if (!authorization || authorization.length > 4096 ||
        !timingSafeEqual(createHash('sha256').update(authorization).digest(), createHash('sha256').update(secret).digest())) {
      return error('unauthorized', 401)
    }

    if (!db) throw new Error('Database unavailable')
    if (!await rate('meet-provisioning-global', 600)) return error('rate_limited', 429)
    const payload = await readJson(request)
    if (!isObject(payload) || typeof payload.fqn !== 'string' || !payload.fqn) return error('invalid_request', 400)
    if (!payload.fqn.startsWith(`${appId}/`)) return error('not_found', 404)
    const room = payload.fqn.slice(appId.length + 1)
    if (!roomIdPattern.test(room)) return error('not_found', 404)

    const { data, error: dbError } = await db.from('bnm_meetings')
      .select('id').eq('id', room).eq('status', 'scheduled').maybeSingle()
    if (dbError) throw dbError
    if (!data) return error('not_found', 404)
    return json({ lobbyEnabled: true, lobbyType: 'WAIT_FOR_APPROVAL' })
  } catch (e) { return failure(e) }
}
