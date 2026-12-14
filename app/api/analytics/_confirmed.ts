import 'server-only'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { db, hash, privacyBlocked, readToken, sameOrigin, SESSION_COOKIE, VISITOR_COOKIE } from './_shared'

type Outcome = 'contact' | 'contact-wizard' | 'application' | 'order'
const outcomes: Record<Outcome, { name: string; paths: readonly string[] }> = {
  contact: { name: 'contact_submitted', paths: ['/contact'] },
  'contact-wizard': { name: 'contact_submitted', paths: ['/contact'] },
  application: { name: 'application_submitted', paths: ['/careers'] },
  order: { name: 'order_submitted', paths: ['/', '/services'] },
}

/**
 * Called only after the business write succeeds. Never pass customer or record data here.
 * The deadline protects the originating request if analytics is unavailable.
 */
export async function recordConfirmedOutcome(request: Request, outcome: Outcome): Promise<void> {
  const controller = new AbortController()
  let stage: 'initialization' | 'visitor lookup' | 'session lookup' | 'page lookup' | 'ingest' = 'initialization'
  const logFailure = (reason: 'failure' | 'timeout') => {
    try { console.error(`[analytics] Confirmed outcome ${reason} during ${stage}`) } catch { /* Logging must not affect the business action. */ }
  }
  const record = async () => {
    if (!db || !outcomes[outcome]) return
    const analyticsRequest = new NextRequest(request.url, { headers: request.headers })
    if (!sameOrigin(analyticsRequest) || privacyBlocked(analyticsRequest)) return
    const secret = readToken(analyticsRequest, SESSION_COOKIE)
    if (!secret) return

    // Unlike ordinary event ingestion, use an abortable lookup so the business response
    // is not held indefinitely by an unavailable analytics database.
    const consent = readToken(analyticsRequest, VISITOR_COOKIE)
    if (!consent) return
    stage = 'visitor lookup'
    const { data: v, error: visitorError } = await db.from('analytics_visitors')
      .select('id,last_seen').eq('token_hash', hash(consent)).eq('consented', true)
      .abortSignal(controller.signal).maybeSingle()
    if (controller.signal.aborted) return
    if (visitorError) { logFailure('failure'); return }
    if (!v || !Number.isFinite(Date.parse(v.last_seen)) || Date.parse(v.last_seen) < Date.now() - 90 * 86400000) return
    stage = 'session lookup'
    const { data: session, error: sessionError } = await db.from('analytics_sessions')
      .select('id,current_page').eq('visitor_id', v.id).eq('token_hash', hash(secret))
      .is('ended_at', null).gt('last_active_at', new Date(Date.now() - 30 * 60000).toISOString())
      .abortSignal(controller.signal).maybeSingle()
    if (controller.signal.aborted) return
    if (sessionError) { logFailure('failure'); return }
    if (!session || !outcomes[outcome].paths.includes(session.current_page)) return
    stage = 'page lookup'
    const { data: page, error: pageError } = await db.from('analytics_page_views')
      .select('id,path').eq('session_id', session.id).eq('path', session.current_page)
      .order('entered_at', { ascending: false }).limit(1).abortSignal(controller.signal).maybeSingle()
    if (controller.signal.aborted) return
    if (pageError) { logFailure('failure'); return }
    if (!page) return

    const at = new Date().toISOString()
    const common = { page_id: page.id, path: page.path, at }
    stage = 'ingest'
    const { error: ingestError } = await db.rpc('analytics_ingest', {
      p_visitor: v.id,
      p_session: session.id,
      p_events: [
        { ...common, id: randomUUID(), type: 'form_success', data: { form: outcome } },
        { ...common, id: randomUUID(), type: 'conversion', data: { name: outcomes[outcome].name } },
      ],
      p_confirmed: true,
    }).abortSignal(controller.signal)
    if (!controller.signal.aborted && ingestError &&
      !(ingestError.code === 'P0001' && ingestError.message === 'Invalid or expired analytics session')) logFailure('failure')
  }
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      record(),
      new Promise<void>(resolve => { timeout = setTimeout(() => { logFailure('timeout'); controller.abort(); resolve() }, 1500) }),
    ])
  } catch { if (!controller.signal.aborted) logFailure('failure') }
  finally { if (timeout) clearTimeout(timeout) }
}
