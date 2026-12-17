const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file, overrides = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText
  const mod = { exports: {} }
  new Function('require', 'module', 'exports', js)(id => id in overrides ? overrides[id] : require(id), mod, mod.exports)
  return mod.exports
}

const core = load('lib/employee-reports/core.ts')
const validSubmission = {
  targetEmployeeId: 'BN-FSD-006',
  categories: ['Abuse', 'Unprofessional Behaviour'],
  reason: 'Repeated inappropriate conduct',
  description: 'The incident happened during a scheduled work discussion.',
  incidentDate: new Date().toISOString().slice(0, 10),
  idempotencyKey: '9c433e43-2bb8-44b9-9b82-9a7e63bfb705',
}
const result = (body, status = 200) => ({ body, status })

test('submission validator accepts multiple distinct categories and trims text', () => {
  const parsed = core.validateSubmission({ ...validSubmission, reason: ' Concern ', description: ' A factual description of the incident. ' })
  assert.deepEqual(parsed.categories, ['Abuse', 'Unprofessional Behaviour'])
  assert.equal(parsed.reason, 'Concern')
  assert.equal(parsed.description, 'A factual description of the incident.')
})

test('submission validator rejects invalid, empty, duplicate, or unexpected fields', () => {
  const invalid = [
    { ...validSubmission, categories: [] },
    { ...validSubmission, categories: ['Other'] },
    { ...validSubmission, categories: ['Abuse', 'Abuse'] },
    { ...validSubmission, categories: ['Abuse'], reporterId: 'attacker' },
    { ...validSubmission, description: 'short' },
    { ...validSubmission, incidentDate: '2026-02-31' },
    { ...validSubmission, idempotencyKey: 'not-a-uuid' },
    { ...validSubmission, targetEmployeeId: 'BN-CEO-001' },
  ]
  for (const item of invalid) assert.throws(() => core.validateSubmission(item), core.InputError)
})

test('incident dates allow the current civil date through UTC+14 but reject later dates', () => {
  const beforeUtcPlus14Midnight = new Date('2026-12-17T09:59:59.999Z')
  const atUtcPlus14Midnight = new Date('2026-12-17T10:00:00.000Z')
  const dateTomorrowUtc = { ...validSubmission, incidentDate: '2026-12-18' }
  const dayAfterTomorrow = { ...validSubmission, incidentDate: '2026-12-19' }

  assert.throws(() => core.validateSubmission(dateTomorrowUtc, beforeUtcPlus14Midnight), core.InputError)
  assert.doesNotThrow(() => core.validateSubmission(dateTomorrowUtc, atUtcPlus14Midnight))
  assert.throws(() => core.validateSubmission(dayAfterTomorrow, atUtcPlus14Midnight), core.InputError)
})

test('date input maximum uses local calendar parts', () => {
  const localDate = new Date(2026, 11, 18, 0, 30)
  assert.equal(core.localDateInputValue(localDate), '2026-12-18')
})

test('admin report filters accept bounded values and reject unbounded pagination or unknown filters', () => {
  assert.deepEqual(core.parseAdminFilters(new URLSearchParams('page=3&pageSize=50&category=Abuse&status=Pending')), {
    page: 3, pageSize: 50, employeeId: null, category: 'Abuse', status: 'Pending',
  })
  for (const query of ['page=10001', 'pageSize=101', 'category=Other', 'status=Deleted', 'employee=BN-CEO-001']) {
    assert.throws(() => core.parseAdminFilters(new URLSearchParams(query)), core.InputError)
  }
})

test('directory response always excludes the five protected rows, even if marked reportable', () => {
  const names = ['Dev Dharrshan', 'Ranjani', 'Ridhesha', 'Priyanka', 'Manju Sri']
  const protectedIds = ['BN-CEO-001', 'BN-CCO-002', 'BN-CMO-003', 'BN-CAO-004', 'BN-CFO-005']
  const rows = [
    ...protectedIds.map((employee_id, i) => ({
      employee_id, display_name: names[i], position: 'Leadership', department: 'Leadership',
      display_order: i + 1, reportable: true,
    })),
    {
      employee_id: 'BN-FSD-006', display_name: 'Ranjith', position: 'Developer',
      department: 'Development', display_order: 6, reportable: true,
    },
    {
      employee_id: 'BN-FSD-007', display_name: 'Roshini', position: 'Developer',
      department: 'Development', display_order: 7, reportable: false,
    },
  ]
  assert.deepEqual(core.eligibleTargets(rows).map(row => row.employee_id), ['BN-FSD-006'])
  for (const name of names) assert.equal(core.eligibleTargets(rows).some(row => row.display_name === name), false)
})

test('authenticated target and admin APIs deny unauthorized callers before querying data', async () => {
  let queries = 0
  const server = {
    db: { from() { queries++; throw new Error('Unexpected database access') } },
    authenticate: async () => null,
    error: (code, status) => result({ error: { code } }, status),
    failure: cause => result({}, cause instanceof core.InputError ? 400 : 503),
    json: result,
    allowRequest: async () => true,
  }
  const targets = load('app/api/employee-reports/targets/route.ts', {
    '@/lib/employee-reports/core': core,
    '@/lib/employee-reports/server': server,
  })
  const listing = load('app/api/admin/employee-reports/route.ts', {
    '@/lib/employee-reports/core': core,
    '@/lib/employee-reports/server': server,
  })
  assert.equal((await targets.GET({})).status, 401)
  assert.equal((await listing.GET({ url: 'https://brandnest.example/api/admin/employee-reports' })).status, 401)
  assert.equal(queries, 0)

  server.authenticate = async () => ({ id: 'employee-id', email: 'employee@example.test', isAdmin: false })
  assert.equal((await listing.GET({ url: 'https://brandnest.example/api/admin/employee-reports' })).status, 403)
  assert.equal(queries, 0)

  const protectedRows = ['BN-CEO-001', 'BN-CCO-002', 'BN-CMO-003', 'BN-CAO-004', 'BN-CFO-005'].map((employee_id, i) => ({
    employee_id,
    display_name: ['Dev Dharrshan', 'Ranjani', 'Ridhesha', 'Priyanka', 'Manju Sri'][i],
    position: 'Leadership',
    department: 'Leadership',
    display_order: i + 1,
    reportable: true,
  }))
  const eligibleRow = {
    employee_id: 'BN-FSD-006', display_name: 'Ranjith', position: 'Developer',
    department: 'Development', display_order: 6, reportable: true,
  }
  server.db = {
    from(table) {
      assert.equal(table, 'employee_directory')
      return {
        select() { return this },
        eq(column, value) { assert.deepEqual([column, value], ['reportable', true]); return this },
        order() { return this },
        then(resolve) { return Promise.resolve({ data: [...protectedRows, eligibleRow], error: null }).then(resolve) },
      }
    },
  }
  const directory = await targets.GET({})
  assert.deepEqual(directory.body.targets.map(row => row.employee_id), ['BN-FSD-006'])
  for (const excludedName of ['Dev Dharrshan', 'Ranjani', 'Ridhesha', 'Priyanka', 'Manju Sri']) {
    assert.equal(JSON.stringify(directory.body).includes(excludedName), false)
  }
})

test('server authentication accepts allowlisted employee identities only', async () => {
  const roles = {
    getRole: email => email === 'employee@example.test' ? 'developer' :
      email === 'admin@example.test' ? 'admin' : 'customer',
    isAdminEmail: email => email === 'admin@example.test',
  }
  const server = load('lib/employee-reports/server.ts', {
    'server-only': {},
    'next/server': { NextResponse: { json: body => body } },
    '@/lib/roles': roles,
    './core': core,
    '@/lib/supabase-admin': {
      supabaseAdmin: {
        auth: {
          getUser: async token => ({
            data: { user: token === 'employee' ? { id: 'staff-id', email: 'employee@example.test' } :
              token === 'admin' ? { id: 'admin-id', email: 'admin@example.test' } :
                { id: 'customer-id', email: 'customer@example.test' } },
            error: null,
          }),
        },
      },
    },
  })
  const request = token => ({ headers: { get: name => name === 'authorization' ? `Bearer ${token}` : null } })
  assert.equal((await server.authenticate(request('employee'))).isAdmin, false)
  assert.equal((await server.authenticate(request('admin'))).isAdmin, true)
  assert.equal(await server.authenticate(request('customer')), null)
  assert.equal(await server.authenticate({ headers: { get: () => null } }), null)
})

test('duplicate idempotency key returns the original report and rejects changed content', async () => {
  const records = new Map()
  let rateCalls = 0
  const actor = { id: 'employee-auth-uuid', email: 'employee@example.test', isAdmin: false }
  const db = {
    from(table) {
      const filters = {}
      let inserted = null
      const query = {
        select() { return this },
        eq(column, value) { filters[column] = value; return this },
        maybeSingle: async () => {
          if (table === 'employee_directory') return {
            data: filters.employee_id === 'BN-FSD-006' && filters.reportable === true ? { employee_id: 'BN-FSD-006' } : null,
          }
          return { data: records.get(`${filters.reporter_id}:${filters.idempotency_key}`) || null }
        },
        insert(value) { inserted = value; return this },
        single: async () => {
          const record = {
            id: 'report-uuid',
            status: 'Pending',
            request_hash: inserted.request_hash,
          }
          records.set(`${inserted.reporter_id}:${inserted.idempotency_key}`, record)
          return { data: { id: record.id, status: record.status }, error: null }
        },
      }
      return query
    },
  }
  const server = {
    db,
    authenticate: async () => actor,
    sameOrigin: () => true,
    readJson: async request => request.json(),
    allowRequest: async () => { rateCalls++; return true },
    error: (code, status, message) => result({ error: { code, message } }, status),
    failure: cause => result({ error: { message: cause.message } }, 503),
    json: result,
    InputError: core.InputError,
  }
  const route = load('app/api/employee-reports/route.ts', {
    'node:crypto': require('node:crypto'),
    '@/lib/employee-reports/core': core,
    '@/lib/employee-reports/server': server,
  })
  const send = body => route.POST(new Request('https://brandnest.example/api/employee-reports', {
    method: 'POST',
    headers: { origin: 'https://brandnest.example', host: 'brandnest.example', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))

  const first = await send(validSubmission)
  assert.equal(first.status, 201)
  const duplicate = await send(validSubmission)
  assert.equal(duplicate.status, 200)
  assert.equal(duplicate.body.duplicate, true)
  assert.equal(duplicate.body.report.id, 'report-uuid')
  assert.equal(rateCalls, 1)

  const changed = await send({ ...validSubmission, reason: 'A different reason' })
  assert.equal(changed.status, 409)
  assert.equal(rateCalls, 1)
})

test('admin status API accepts only status changes and provides no delete endpoint', async () => {
  let updated
  let filters = []
  const db = {
    from(table) {
      assert.equal(table, 'employee_reports')
      return {
        update(value) { updated = value; return this },
        eq(column, value) { filters.push([column, value]); return this },
        select() { return this },
        maybeSingle: async () => ({ data: { id: filters[0][1], status: updated.status, updated_at: '2026-12-17T10:00:00Z' } }),
      }
    },
  }
  const server = {
    db,
    authenticate: async () => ({ id: 'admin-id', email: 'admin@example.test', isAdmin: true }),
    sameOrigin: () => true,
    readJson: async request => request.json(),
    allowRequest: async () => true,
    error: (code, status) => result({ error: { code } }, status),
    failure: cause => result({}, cause instanceof core.InputError ? 400 : 503),
    json: result,
  }
  const route = load('app/api/admin/employee-reports/[id]/route.ts', {
    '@/lib/employee-reports/core': core,
    '@/lib/employee-reports/server': server,
  })
  const context = { params: Promise.resolve({ id: '9c433e43-2bb8-44b9-9b82-9a7e63bfb705' }) }
  const request = body => new Request('https://brandnest.example/api/admin/employee-reports/id', {
    method: 'PATCH',
    headers: { origin: 'https://brandnest.example', host: 'brandnest.example', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  assert.equal((await route.PATCH(request({ status: 'Resolved' }), context)).status, 200)
  assert.deepEqual(updated, { status: 'Resolved' })
  assert.deepEqual(filters, [['id', '9c433e43-2bb8-44b9-9b82-9a7e63bfb705']])
  assert.equal((await route.PATCH(request({ status: 'Resolved', description: 'edit' }), context)).status, 400)
  assert.equal(route.DELETE, undefined)
})

test('migration seeds the directory and denies direct report-table access with immutable content', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '034_employee_reports.sql'), 'utf8')
  const roster = sql.match(/\('BN-[A-Z]{2,3}-\d{3}',\s*\d+,\s*'[^']+'/g) || []
  assert.equal(roster.length, 25)
  assert.match(sql, /'BN-CEO-001'.*'BN-CCO-002'.*'BN-CMO-003'.*'BN-CAO-004'.*'BN-CFO-005'/s)
  assert.match(sql, /alter table public\.employee_reports enable row level security/i)
  assert.match(sql, /alter table public\.employee_directory enable row level security/i)
  assert.match(sql, /revoke all on table public\.employee_reports from public, anon, authenticated/i)
  assert.match(sql, /revoke all on table public\.employee_directory from public, anon, authenticated/i)
  assert.match(sql, /grant select, insert, update on table public\.employee_reports to service_role/i)
  assert.doesNotMatch(sql, /insert into public\.employee_reports/i)
  assert.doesNotMatch(sql, /grant[^;]*delete[^;]*employee_reports/i)
  assert.match(sql, /to_jsonb\(new\) - 'status'/i)
  assert.match(sql, /employee_reports_require_reportable_target/i)
})
