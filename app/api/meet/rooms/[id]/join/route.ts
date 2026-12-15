import { NextRequest } from 'next/server'
import { roomIdPattern } from '@/lib/meet/core'
import { auth, error, failure, joinInput, rate, readJson } from '@/lib/meet/server'

export const runtime = 'nodejs'
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!await rate('meet-join-global', 120)) return error('rate_limited', 429)
    const { id } = await params
    if (!roomIdPattern.test(id)) return error('not_found', 404)
    if (await auth(request, true) === false) return error('unauthorized', 401)
    joinInput(await readJson(request))
    // Provisioning failures may cause JaaS to start a room without a lobby.
    // Do not issue tokens until provider-enforced fail-closed behavior is established.
    return error('service_unavailable', 503, 'Meeting joining is unavailable')
  } catch (e) { return failure(e) }
}
