import { NextRequest } from 'next/server'
import { body, cookieOptions, db, denied, failure, hash, InputError, json, object, privacyBlocked, rateLimit, readToken, sameOrigin, SESSION_COOKIE, token, VISITOR_COOKIE } from '../_shared'

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    if (!await rateLimit(request, 'consent', 30)) return denied(429)
    if (!db) throw new Error('Unavailable')
    const input = await body(request, 1024)
    if (!object(input) || typeof input.granted !== 'boolean') throw new InputError()
    const old = readToken(request, VISITOR_COOKIE)
    if (!input.granted || privacyBlocked(request)) {
      if (old) {
        const { error } = await db.from('analytics_visitors').delete().eq('token_hash', hash(old))
        if (error) throw error
      }
      const response = json({ granted: false })
      response.cookies.set(VISITOR_COOKIE, '', { ...cookieOptions, maxAge: 0 })
      response.cookies.set(SESSION_COOKIE, '', { ...cookieOptions, maxAge: 0 })
      return response
    }
    if (old) {
      const { data, error } = await db.from('analytics_visitors').select('id').eq('token_hash', hash(old)).eq('consented', true).maybeSingle()
      if (error) throw error
      if (data) return json({ granted: true })
    }
    const secret = token()
    const { data, error } = await db.from('analytics_visitors').insert({ token_hash: hash(secret), consented: true }).select('id').single()
    if (error) throw error
    const { error: consentError } = await db.from('analytics_consent').insert({ visitor_id: data.id, granted: true })
    if (consentError) {
      await db.from('analytics_visitors').delete().eq('id', data.id)
      throw consentError
    }
    const response = json({ granted: true })
    response.cookies.set(VISITOR_COOKIE, secret, cookieOptions)
    response.cookies.set(SESSION_COOKIE, '', { ...cookieOptions, maxAge: 0 })
    return response
  } catch (error) { return failure(error) }
}
