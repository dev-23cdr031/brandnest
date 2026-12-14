const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

function load(file, mocks, extra = {}) {
  const source = fs.readFileSync(path.resolve(__dirname, file), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const exports = {}
  vm.runInNewContext(code, { exports, require: name => mocks[name] || require(name), process, Buffer, URL, Date, AbortController, setTimeout, clearTimeout, ...extra })
  return exports
}

function setup({ path: pagePath = '/contact', visitorToken = 'visitor', sessionToken = 'session', visitorSeen = new Date().toISOString(), sessionSeen = new Date().toISOString(), error = false, hang = false, failureStage, failureMode = 'returned', expiredDuringIngest = false, logThrows = false } = {}) {
  const calls = []
  const logs = []
  const sensitiveError = { code: 'XX000', message: 'private@example.test secret-token' }
  const rows = {
    analytics_visitors: { id: 'visitor-id', last_seen: visitorSeen, token_hash: 'hash:visitor', consented: true },
    analytics_sessions: { id: 'session-id', visitor_id: 'visitor-id', token_hash: 'hash:session', current_page: pagePath, ended_at: null, last_active_at: sessionSeen },
    analytics_page_views: { id: 'page-id', session_id: 'session-id', path: pagePath },
  }
  const db = {
    from(table) {
      const filters = []
      const query = {
        select() { return this },
        eq(key, value) { filters.push([key, value]); return this },
        is(key, value) { filters.push([key, value]); return this },
        gt(key, value) { filters.push([key, { after: value }]); return this },
        order() { return this },
        limit() { return this },
        abortSignal() { return this },
        async maybeSingle() {
          if (hang) return new Promise(() => {})
          if (error) throw new Error('database unavailable')
          if (failureStage === table) {
            if (failureMode === 'throw') throw new Error(sensitiveError.message)
            if (failureMode === 'hang') return new Promise(resolve => setTimeout(() => resolve({ data: null, error: sensitiveError }), 30))
            return { data: null, error: sensitiveError }
          }
          const row = rows[table]
          const matches = filters.every(([key, value]) => typeof value === 'object' && value !== null && value.after ? row[key] > value.after : row[key] === value)
          return { data: matches ? row : null, error: null }
        },
      }
      return query
    },
    rpc(name, payload) {
      calls.push({ name, payload })
      return { abortSignal: async () => {
        if (expiredDuringIngest) return { data: null, error: { code: 'P0001', message: 'Invalid or expired analytics session' } }
        if (failureStage === 'ingest') {
          if (failureMode === 'throw') throw new Error(sensitiveError.message)
          if (failureMode === 'hang') return new Promise(resolve => setTimeout(() => resolve({ data: null, error: sensitiveError }), 30))
          return { data: null, error: sensitiveError }
        }
        return { data: 2, error: null }
      } }
    },
  }
  class NextRequest {
    constructor(url, options) { this.url = url; this.headers = options.headers; this.cookies = { visitor: visitorToken, session: sessionToken } }
  }
  const shared = {
    db, hash: value => `hash:${value}`, privacyBlocked: request => request.headers.get('sec-gpc') === '1',
    sameOrigin: request => request.headers.get('origin') === 'https://site.test',
    readToken: (request, name) => request.cookies[name], SESSION_COOKIE: 'session', VISITOR_COOKIE: 'visitor',
  }
  const options = { console: { error: (...args) => { if (logThrows) throw new Error('logging unavailable'); logs.push(args) } }, ...((hang || failureMode === 'hang') ? { setTimeout: fn => setTimeout(fn, 10) } : {}) }
  const { recordConfirmedOutcome } = load('../_confirmed.ts', { 'server-only': {}, 'next/server': { NextRequest }, './_shared': shared }, options)
  const request = new Request('https://site.test/api/contact', { headers: { origin: 'https://site.test' } })
  return { calls, logs, recordConfirmedOutcome, request }
}

test('verified outcome records only fixed metadata for the matching consented session and page', async () => {
  const { calls, recordConfirmedOutcome, request } = setup()
  await recordConfirmedOutcome(request, 'contact-wizard')
  assert.equal(calls.length, 1)
  const { name, payload } = calls[0]
  assert.equal(name, 'analytics_ingest')
  assert.equal(payload.p_confirmed, true)
  assert.equal(payload.p_session, 'session-id')
  assert.deepEqual(JSON.parse(JSON.stringify(payload.p_events.map(({ type, data, path }) => ({ type, data, path })))), [
    { type: 'form_success', data: { form: 'contact-wizard' }, path: '/contact' },
    { type: 'conversion', data: { name: 'contact_submitted' }, path: '/contact' },
  ])
})

test('missing consent, wrong session, wrong page and privacy signal prevent recording', async () => {
  for (const options of [{ visitorToken: '' }, { sessionToken: 'stolen-or-wrong' }, { path: '/careers' }, { visitorSeen: '2020-01-01T00:00:00.000Z' }, { sessionSeen: '2020-01-01T00:00:00.000Z' }]) {
    const { calls, logs, recordConfirmedOutcome, request } = setup(options)
    await recordConfirmedOutcome(request, 'contact')
    assert.equal(calls.length, 0)
    assert.equal(logs.length, 0)
  }
  const { calls, recordConfirmedOutcome } = setup()
  await recordConfirmedOutcome(new Request('https://site.test/api/contact', { headers: { origin: 'https://site.test', 'sec-gpc': '1' } }), 'contact')
  assert.equal(calls.length, 0)
})

test('application and order outcomes use their fixed names and eligible pages', async () => {
  for (const [kind, page, name] of [['application', '/careers', 'application_submitted'], ['order', '/', 'order_submitted'], ['order', '/services', 'order_submitted']]) {
    const { calls, recordConfirmedOutcome, request } = setup({ path: page })
    await recordConfirmedOutcome(request, kind)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].payload.p_events[1].data.name, name)
  }
})

test('analytics errors and stalled lookups do not reject the business action', async () => {
  for (const options of [{ error: true }, { hang: true }]) {
    const { calls, logs, recordConfirmedOutcome, request } = setup(options)
    await assert.doesNotReject(recordConfirmedOutcome(request, 'contact'))
    assert.equal(calls.length, 0)
    assert.equal(logs.length, 1)
  }
})

test('database failures and timeouts are logged without request or error details', async () => {
  for (const [failureStage, label] of [['analytics_visitors', 'visitor lookup'], ['analytics_sessions', 'session lookup'], ['analytics_page_views', 'page lookup'], ['ingest', 'ingest']]) {
    for (const failureMode of ['returned', 'throw', 'hang']) {
      const { logs, recordConfirmedOutcome, request } = setup({ failureStage, failureMode })
      await assert.doesNotReject(recordConfirmedOutcome(request, 'contact'))
      if (failureMode === 'hang') await new Promise(resolve => setTimeout(resolve, 40))
      assert.deepEqual(logs, [[`[analytics] Confirmed outcome ${failureMode === 'hang' ? 'timeout' : 'failure'} during ${label}`]])
    }
  }
})

test('a session expiring during ingestion is not logged as an error', async () => {
  const { logs, recordConfirmedOutcome, request } = setup({ expiredDuringIngest: true })
  await assert.doesNotReject(recordConfirmedOutcome(request, 'contact'))
  assert.equal(logs.length, 0)
})

test('a logging failure cannot reject the business action', async () => {
  const { recordConfirmedOutcome, request } = setup({ failureStage: 'ingest', logThrows: true })
  await assert.doesNotReject(recordConfirmedOutcome(request, 'contact'))
})

test('business routes request confirmation only after a successful insert', async () => {
  const cases = [
    { file: '../../contact/route.ts', kind: 'contact-wizard', form: { source: 'wizard', name: 'Example', email: 'person@example.test', description: 'Project' } },
    { file: '../../applications/route.ts', kind: 'application', json: { fullName: 'Example', email: 'person@example.test' } },
    { file: '../../orders/route.ts', kind: 'order', json: { service: 'Design', price: '1', name: 'Example', email: 'person@example.test', phone: '123', details: 'Project' } },
  ]
  for (const item of cases) {
    let failed = false
    const calls = []
    const client = {
      from() {
        return {
          insert() {
            const result = failed ? { data: null, error: { message: 'write failed' } } : { data: { id: '12345678-example' }, error: null }
            const promise = Promise.resolve(result)
            promise.select = () => ({ single: async () => result })
            return promise
          },
        }
      },
    }
    const mocks = {
      'next/server': { NextResponse: { json: (body, options) => ({ body, status: options.status }) } },
      '@/lib/supabase-admin': { supabaseAdmin: client },
      '@/app/api/analytics/_confirmed': { recordConfirmedOutcome: async (...args) => { calls.push(args) } },
      '@/lib/application-confirmation-email': {},
      '@/lib/order-confirmation-email': {},
    }
    const environment = { env: { NEXT_PUBLIC_SITE_URL: 'https://site.test' } }
    const { POST } = load(item.file, mocks, { process: environment, Request, Response, TransformStream, File, console: { error() {} } })
    const makeRequest = () => {
      if (item.form) {
        const form = new FormData()
        Object.entries(item.form).forEach(([key, value]) => form.set(key, value))
        return new Request('https://site.test/api/contact', { method: 'POST', body: form })
      }
      return new Request('https://site.test/api/action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(item.json) })
    }
    const request = makeRequest()
    const success = await POST(request)
    assert.equal(success.status, 201)
    assert.equal(calls.length, 1)
    assert.equal(calls[0][0], request)
    assert.equal(calls[0][1], item.kind)
    assert.equal(calls[0].length, 2)
    failed = true
    const failure = await POST(makeRequest())
    assert.equal(failure.status, 500)
    assert.equal(calls.length, 1)
  }
})
