const { test } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const ts = require('typescript')
const path = require('node:path')

function load(file, overrides = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText
  const mod = { exports: {} }
  new Function('require', 'module', 'exports', js)(id => id in overrides ? overrides[id] : require(id), mod, mod.exports)
  return mod.exports
}
const core = load('lib/meet/core.ts')
const id = 'a'.repeat(48)
const response = (body, status = 200) => ({ body, status })

test('JaaS signatures cover exact body, timestamp and v1 with bounded replay window', () => {
  const body = '{"fqn":"app/room"}'
  const timestamp = 1700000000
  const signature = crypto.createHmac('sha256', 'secret').update(`${timestamp}.${body}`).digest('base64')
  const header = `t=${timestamp},v0=ignored,v1=${signature}`
  assert.equal(core.verifyJaasSignature(body, header, 'secret', timestamp * 1000), true)
  assert.equal(core.verifyJaasSignature(body + ' ', header, 'secret', timestamp * 1000), false)
  assert.equal(core.verifyJaasSignature(body, header, 'secret', (timestamp + 301) * 1000), false)
  assert.equal(core.verifyJaasSignature(body, `t=${timestamp},t=${timestamp},v1=${signature}`, 'secret', timestamp * 1000), false)
  assert.equal(core.verifyJaasSignature(body, `t=${timestamp},v0=${signature}`, 'secret', timestamp * 1000), false)
})

test('password hashes use random salts and reject wrong or malformed passwords', async () => {
  const first = await core.hashPassword('correct horse')
  const second = await core.hashPassword('correct horse')
  assert.notEqual(first, second)
  assert.equal(await core.verifyPassword('correct horse', first), true)
  assert.equal(await core.verifyPassword('incorrect', first), false)
  assert.equal(await core.verifyPassword('correct horse', 'scrypt$broken'), false)
})

test('meeting input, high-entropy identifiers and configured origin are constrained', () => {
  const meeting = { title: 'Review', description: '', startsAt: '2026-12-15T10:00:00Z', durationMinutes: 30 }
  assert.equal(core.meetingInput(meeting, true).startsAt, '2026-12-15T10:00:00.000Z')
  for (const change of [{ durationMinutes: 0 }, { startsAt: 'tomorrow' }, { startsAt: '2026-02-31T10:00:00Z' }, { title: '\n' }, { password: 'short' }, { hostId: 'other' }]) {
    assert.throws(() => core.meetingInput({ ...meeting, ...change }, true), core.InputError)
  }
  assert.throws(() => core.meetingInput({ ...meeting, password: 'password' }, false), core.InputError)
  assert.match(core.newRoomId(), core.roomIdPattern)
  assert.notEqual(core.newRoomId(), core.newRoomId())
  assert.equal(core.publicOrigin('https://brandnest.example'), 'https://brandnest.example')
  for (const origin of ['http://example.test', 'https://example.test/path', 'https://user@example.test', 'https://example.test?x=1']) {
    assert.throws(() => core.publicOrigin(origin))
  }
  const now = Date.parse('2026-12-15T10:00:00Z')
  assert.doesNotThrow(() => core.assertNotPast('2026-12-15T09:55:00Z', now))
  assert.throws(() => core.assertNotPast('2026-12-15T09:54:59Z', now), core.InputError)
})

test('provisioning accepts signed fqn-only payload for an existing scheduled room', async () => {
  process.env.JAAS_WEBHOOK_SECRET = 'test-secret'
  process.env.JAAS_APP_ID = 'app'
  let roomExists = true
  const filters = []
  const db = { from: () => ({ select() { return this }, eq(...args) { filters.push(args); return this }, async maybeSingle() { return { data: roomExists ? { id } : null } } }) }
  const server = {
    db, rate: async () => true, json: response,
    error: (code, status) => response({ error: { code } }, status),
    failure: () => response({}, 503), readBody: async r => r.body,
  }
  const route = load('app/api/meet/webhook/route.ts', { '@/lib/meet/core': core, '@/lib/meet/server': server })
  const body = JSON.stringify({ fqn: `app/${id}` })
  const t = Math.floor(Date.now() / 1000)
  const sig = crypto.createHmac('sha256', 'test-secret').update(`${t}.${body}`).digest('base64')
  const req = signature => ({ body, headers: { get: () => signature } })
  assert.deepEqual(await route.POST(req(`t=${t},v1=${sig}`)), response({ lobbyEnabled: true, lobbyType: 'WAIT_FOR_APPROVAL' }))
  assert.deepEqual(filters, [['id', id], ['status', 'scheduled']])
  assert.equal((await route.POST(req(`t=${t},v1=invalid`))).status, 401)
  roomExists = false
  assert.equal((await route.POST(req(`t=${t},v1=${sig}`))).status, 404)
  delete process.env.JAAS_WEBHOOK_SECRET
  delete process.env.JAAS_APP_ID
})

test('separate provisioning authenticates the header and fails closed for invalid rooms and failures', async () => {
  const previousSecret = process.env.JAAS_PROVISIONING_SECRET
  const previousAppId = process.env.JAAS_APP_ID
  process.env.JAAS_PROVISIONING_SECRET = 'Bearer test-provisioning-secret'
  process.env.JAAS_APP_ID = 'app'
  let state = 'scheduled'
  let queries = 0
  let filters = []
  const db = {
    from(table) {
      queries++
      assert.equal(table, 'bnm_meetings')
      filters = []
      return {
        select() { return this },
        eq(...args) { filters.push(args); return this },
        async maybeSingle() {
          if (state === 'database-error') return { data: null, error: new Error('database unavailable') }
          return { data: state === 'scheduled' ? { id } : null, error: null }
        },
      }
    },
  }
  const server = load('lib/meet/server.ts', {
    'server-only': {}, '@/lib/supabase-admin': { supabaseAdmin: db }, './core': core,
  })
  const route = load('app/api/meet/provisioning/route.ts', {
    '@/lib/meet/core': core, '@/lib/meet/server': { ...server, rate: async () => true },
  })
  const request = (body, authorization = 'Bearer test-provisioning-secret', contentType = 'application/json') => {
    const headers = { 'content-type': contentType }
    if (authorization !== null) headers.authorization = authorization
    return new Request('https://brandnest.example/api/meet/provisioning', { method: 'POST', headers, body })
  }
  const body = JSON.stringify({ fqn: `app/${id}` })

  try {
    const success = await route.POST(request(body))
    assert.equal(success.status, 200)
    assert.deepEqual(await success.json(), { lobbyEnabled: true, lobbyType: 'WAIT_FOR_APPROVAL' })
    assert.deepEqual(filters, [['id', id], ['status', 'scheduled']])

    queries = 0
    for (const invalid of [null, 'Bearer wrong', 'test-provisioning-secret', 'Bearer test-provisioning-secreu', 'x'.repeat(4097)]) {
      assert.equal((await route.POST(request(body, invalid))).status, 401)
    }
    assert.equal(queries, 0)
    for (const malformed of ['{', '{}', '[]', '{"fqn":3}']) {
      assert.equal((await route.POST(request(malformed))).status, 400)
    }
    assert.equal((await route.POST(request(body, undefined, 'text/plain'))).status, 400)
    const wrongApp = await route.POST(request(JSON.stringify({ fqn: `other/${id}` })))
    assert.equal(wrongApp.status, 404)
    assert.equal((await wrongApp.json()).lobbyEnabled, undefined)
    assert.equal((await route.POST(request(JSON.stringify({ fqn: `app/${id}/extra` })))).status, 404)

    for (const unavailable of ['unknown', 'cancelled']) {
      state = unavailable
      const rejected = await route.POST(request(body))
      assert.equal(rejected.status, 404)
      assert.equal((await rejected.json()).lobbyEnabled, undefined)
    }
    state = 'database-error'
    const failed = await route.POST(request(body))
    assert.equal(failed.status, 503)
    assert.equal((await failed.json()).lobbyEnabled, undefined)
    delete process.env.JAAS_PROVISIONING_SECRET
    assert.equal((await route.POST(request(body))).status, 503)
  } finally {
    if (previousSecret === undefined) delete process.env.JAAS_PROVISIONING_SECRET
    else process.env.JAAS_PROVISIONING_SECRET = previousSecret
    if (previousAppId === undefined) delete process.env.JAAS_APP_ID
    else process.env.JAAS_APP_ID = previousAppId
  }
})

test('join never releases a token even for valid input and authenticated actor', async () => {
  const server = {
    auth: async () => ({ id: 'host' }), rate: async () => true,
    joinInput: () => {}, readJson: async () => ({ displayName: 'Host' }),
    error: (code, status) => response({ error: { code } }, status),
    failure: () => response({}, 503),
  }
  const route = load('app/api/meet/rooms/[id]/join/route.ts', { '@/lib/meet/core': core, '@/lib/meet/server': server })
  const result = await route.POST({}, { params: Promise.resolve({ id }) })
  assert.equal(result.status, 503)
  assert.equal(result.body.jwt, undefined)
})

test('editing and cancelling scope database mutations to the authenticated host', async () => {
  process.env.MEET_PUBLIC_ORIGIN = 'https://brandnest.example'
  const filters = []
  const db = { from: () => ({
    update() { return this }, select() { return this },
    eq(...args) { filters.push(args); return this },
    async maybeSingle() { return { data: null } },
  }) }
  const server = {
    db, auth: async () => ({ id: 'caller' }), rate: async () => true,
    json: response, error: (code, status) => response({ error: { code } }, status),
    failure: () => response({}, 503), meeting: value => value,
    readJson: async () => ({ title: 'Review', description: '', startsAt: new Date(Date.now() + 3600000).toISOString(), durationMinutes: 30 }),
  }
  const edit = load('app/api/meet/meetings/[id]/route.ts', { '@/lib/meet/core': core, '@/lib/meet/server': server })
  const cancel = load('app/api/meet/meetings/[id]/cancel/route.ts', { '@/lib/meet/core': core, '@/lib/meet/server': server })
  assert.equal((await edit.PATCH({}, { params: Promise.resolve({ id }) })).status, 404)
  assert.ok(filters.some(([column, value]) => column === 'host_id' && value === 'caller'))
  assert.ok(filters.some(([column, value]) => column === 'status' && value === 'scheduled'))
  filters.length = 0
  assert.equal((await cancel.POST({}, { params: Promise.resolve({ id }) })).status, 404)
  assert.ok(filters.some(([column, value]) => column === 'host_id' && value === 'caller'))
  let queries = 0
  const originalFrom = db.from
  db.from = () => {
    const query = originalFrom()
    queries++
    if (queries === 2) query.maybeSingle = async () => ({ data: { id } })
    return query
  }
  assert.equal((await edit.PATCH({}, { params: Promise.resolve({ id }) })).status, 409)
  delete process.env.MEET_PUBLIC_ORIGIN
})

test('creation replays only the same host and request, rejecting conflicting keys', async () => {
  process.env.MEET_PUBLIC_ORIGIN = 'https://brandnest.example'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
  const input = { title: 'Review', description: '', startsAt: new Date(Date.now() - 600000).toISOString(), durationMinutes: 30 }
  const key = 'f7c631d0-4087-4a2d-b6f8-176ff85c3cd7'
  const filters = []
  let existing = { id, request_hash: core.requestHash(core.meetingInput(input, true), 'test-key') }
  const db = { from: () => ({
    select() { return this }, eq(...args) { filters.push(args); return this },
    async maybeSingle() { return { data: existing } },
    insert() { throw new Error('Replay must not insert') },
  }) }
  const server = {
    db, auth: async () => ({ id: 'caller' }), rate: async () => true,
    json: response, error: (code, status) => response({ error: { code } }, status),
    failure: e => response({}, e instanceof core.InputError ? 400 : 503), meeting: value => ({ id: value.id }),
    readJson: async () => input,
  }
  const route = load('app/api/meet/meetings/route.ts', { '@/lib/meet/core': core, '@/lib/meet/server': server })
  const request = { headers: { get: () => key } }
  assert.deepEqual(await route.POST(request), response({ meeting: { id } }))
  assert.ok(filters.some(([column, value]) => column === 'host_id' && value === 'caller'))
  assert.ok(filters.some(([column, value]) => column === 'idempotency_key' && value === key))
  existing = { id, request_hash: 'different' }
  assert.equal((await route.POST(request)).status, 409)
  existing = null
  assert.equal((await route.POST(request)).status, 400)
  delete process.env.MEET_PUBLIC_ORIGIN
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
})

test('admin endpoints reject unauthenticated and non-admin callers before database access', async () => {
  const admins = load('lib/admin-email.ts')
  let actor = null
  let accesses = 0
  const server = {
    auth: async () => actor, db: { from() { accesses++; throw Error('Unexpected database access') } },
    rate: async () => { throw Error('Unexpected rate check') },
    json: response, error: (code, status) => response({ error: { code } }, status),
    failure: () => response({}, 503),
  }
  const imports = { '@/lib/meet/server': server, '@/lib/meet/core': core, '@/lib/admin-email': admins }
  const report = load('app/api/meet/admin/route.ts', imports)
  const cancel = load('app/api/meet/admin/[id]/cancel/route.ts', imports)
  const params = { params: Promise.resolve({ id }) }
  assert.equal((await report.GET({})).status, 401)
  assert.equal((await cancel.POST({}, params)).status, 401)
  actor = { email: 'not-an-admin@example.test' }
  assert.equal((await report.GET({})).status, 403)
  assert.equal((await cancel.POST({}, params)).status, 403)
  assert.equal(accesses, 0)
})

test('admin report exposes limited metadata and cancelled-only changes are rejected', async () => {
  const admins = load('lib/admin-email.ts')
  const filters = []
  const fields = []
  let page = 0
  let mode = 'report'
  const record = { id, title: 'Review', starts_at: '2027-01-01T10:00:00Z', duration_minutes: 30, status: 'scheduled', host_id: 'host', password_hash: 'secret', description: 'private' }
  const db = { from(table) {
    assert.equal(table, 'bnm_meetings')
    return {
      select(value) { fields.push(value); return this }, order() { return this },
      limit() { return this }, gt() { return this },
      then(resolve) { return Promise.resolve({ data: page++ === 0 ? [record] : [] }).then(resolve) },
      update() { return this }, eq(...args) { filters.push(args); return this },
      async maybeSingle() { return { data: mode === 'cancel-update' ? null : { id } } },
    }
  } }
  const actualServer = load('lib/meet/server.ts', {
    'server-only': {}, 'next/server': {}, '@/lib/supabase-admin': { supabaseAdmin: db }, './core': core,
  })
  const server = {
    ...actualServer, db, auth: async () => ({ email: admins.ADMIN_EMAILS[0] }), rate: async () => true,
    json: response, error: (code, status) => response({ error: { code } }, status), failure: () => response({}, 503),
  }
  const imports = { '@/lib/meet/server': server, '@/lib/meet/core': core, '@/lib/admin-email': admins }
  const report = load('app/api/meet/admin/route.ts', imports)
  const result = await report.GET({})
  assert.deepEqual(result.body.summary, { total: 1, scheduled: 1, cancelled: 0 })
  assert.deepEqual(result.body.items, [{ id, title: 'Review', startsAt: record.starts_at, durationMinutes: 30, status: 'scheduled', hostId: 'host' }])
  assert.doesNotMatch(fields[0], /password|description/)
  mode = 'cancel-update'
  let calls = 0
  const oldFrom = db.from
  db.from = table => {
    const query = oldFrom(table)
    calls++
    if (calls === 2) query.maybeSingle = async () => ({ data: { id } })
    return query
  }
  const cancel = load('app/api/meet/admin/[id]/cancel/route.ts', imports)
  assert.equal((await cancel.POST({}, { params: Promise.resolve({ id }) })).status, 409)
  assert.ok(filters.some(([column, value]) => column === 'status' && value === 'scheduled'))
  db.from = table => {
    const query = oldFrom(table)
    query.maybeSingle = async () => ({ data: { ...record, status: 'cancelled' } })
    return query
  }
  const success = await cancel.POST({}, { params: Promise.resolve({ id }) })
  assert.equal(success.status, 200)
  assert.deepEqual(success.body.meeting, { id, title: 'Review', startsAt: record.starts_at, durationMinutes: 30, status: 'cancelled', hostId: 'host' })
  server.rate = async () => false
  assert.equal((await cancel.POST({}, { params: Promise.resolve({ id }) })).status, 429)
})

test('database excludes client roles and exposes rate limiting only to service role', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '030_brandnest_meet.sql'), 'utf8')
  assert.match(sql, /alter table public\.bnm_meetings enable row level security/i)
  assert.match(sql, /revoke all on public\.bnm_meetings from public, anon, authenticated/i)
  assert.match(sql, /revoke all on function public\.bnm_allow_request\(text, integer, integer\) from public, anon, authenticated/i)
  assert.match(sql, /on conflict \(bucket\) do update/i)
})
