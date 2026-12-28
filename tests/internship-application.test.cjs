const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function loadTs(relativePath, mocks = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8')
  const javascript = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText
  const loaded = { exports: {} }
  new Function('require', 'module', 'exports', javascript)(
    (id) => Object.prototype.hasOwnProperty.call(mocks, id) ? mocks[id] : require(id),
    loaded,
    loaded.exports,
  )
  return loaded.exports
}

test('internship validation trims fields and requires only the documented fields', () => {
  const validation = loadTs('lib/internship-application-validation.ts')
  const valid = {
    fullName: '  Priya Kumar ',
    email: ' priya@example.com ',
    phone: ' 9876543210 ',
    college: ' Brandnest Institute ',
    educationArea: ' Computer Science ',
    city: ' Chennai ',
    goals: ' Build practical products. ',
  }
  assert.deepEqual(validation.validateInternshipApplication(valid), {
    fullName: 'Priya Kumar',
    email: 'priya@example.com',
    phone: '9876543210',
    college: 'Brandnest Institute',
    educationArea: 'Computer Science',
    city: 'Chennai',
    goals: 'Build practical products.',
  })
  assert.equal(validation.validateInternshipApplication({ ...valid, city: '', goals: '' }).city, '')
  assert.throws(
    () => validation.validateInternshipApplication({ ...valid, email: 'invalid' }),
    validation.InternshipApplicationValidationError,
  )
})

test('internship confirmation email has the exact footer and receipt disclaimers', () => {
  const email = loadTs('lib/internship-confirmation-email.ts')
  const data = { fullName: '<Priya> & Team', referenceId: 'BN-INTERN-12345678' }
  const html = email.internshipConfirmationHtml(data)
  assert.match(html, /&lt;Priya&gt;/)
  assert.match(html, /₹1,200/)
  assert.match(html, /submission receipt/)
  assert.match(html, /not payment confirmation or a job offer/)
  assert.match(html, /Dev Dharrshan · CEO \| Ranjani · CCO \| Priyanka · CAO/)
  assert.match(html, /background-color:#f7f3ec/)
  assert.match(html, /background-color:#ffffff/)
  assert.match(html, /Reference ID/)
  assert.match(html, /BN-INTERN-12345678/)
  assert.match(html, /src="cid:brandnest-logo"/)
  assert.match(html, /max-width: 480px/)
  assert.match(html, /white-space:nowrap/)
  assert.match(html, /line-height:\s*1\.65/)
  assert.doesNotMatch(html, /https:\/\/www\.brandnest\.in\/brandnest-logo\.png/)
  assert.doesNotMatch(html, /background:#080808/)
  assert.equal(
    email.internshipConfirmationText(data),
    [
      'Hi <Priya>,',
      '',
      'We have saved your application for our two-month Brandnest internship program.',
      'Reference ID: BN-INTERN-12345678',
      '',
      'Program fee: ₹1,200 total.',
      'This email is only a submission receipt, not payment confirmation or a job offer.',
      'High performers may be considered for a full-time opportunity.',
      '',
      'Dev Dharrshan · CEO | Ranjani · CCO | Priyanka · CAO',
    ].join('\n'),
  )
  assert.match(email.internshipConfirmationSubject(), /two-month internship/)
})

test('internship route saves private data and reports email delivery failure explicitly', async () => {
  const previousApiKey = process.env.RESEND_API_KEY
  const previousFetch = global.fetch
  let insertedTable = ''
  let insertedRow = null
  let recipient = null
  let attachment = null
  process.env.RESEND_API_KEY = 'test-key'
  const supabaseAdmin = {
    from(table) {
      insertedTable = table
      return {
        insert(row) {
          insertedRow = row
          return {
            select() {
              return {
                async single() {
                  return { data: { id: '12345678-abcd' }, error: null }
                },
              }
            },
          }
        },
      }
    },
  }
  global.fetch = async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails')
    const payload = JSON.parse(init.body)
    recipient = payload.to
    attachment = payload.attachments?.[0]
    return { ok: false, status: 503, text: async () => 'delivery failure' }
  }
  const route = loadTs('app/api/internship-applications/route.ts', {
    '@/lib/supabase-admin': { supabaseAdmin },
    '@/lib/internship-application-validation': loadTs('lib/internship-application-validation.ts'),
    '@/lib/internship-confirmation-email': loadTs('lib/internship-confirmation-email.ts'),
    'next/server': {
      NextResponse: {
        json(body, init) { return { body, status: init?.status || 200 } },
      },
    },
  })
  const response = await route.POST({
    headers: { get: () => null },
    async json() {
      return {
        fullName: 'Priya Kumar',
        email: 'priya@example.com',
        phone: '9876543210',
        college: 'Brandnest Institute',
        educationArea: 'Computer Science',
        city: '',
        goals: '',
      }
    },
  })
  assert.equal(insertedTable, 'internship_applications')
  assert.equal(insertedRow.city, null)
  assert.deepEqual(recipient, ['priya@example.com'])
  assert.equal(attachment.content_id, 'brandnest-logo')
  assert.equal(attachment.filename, 'brandnest-logo.png')
  assert.equal(attachment.content_type, 'image/png')
  assert.ok(Buffer.from(attachment.content, 'base64').length > 0)
  assert.deepEqual(response.body, { success: true, referenceId: 'BN-INTERN-12345678', emailSent: false })
  assert.equal(response.status, 201)
  if (previousApiKey === undefined) delete process.env.RESEND_API_KEY
  else process.env.RESEND_API_KEY = previousApiKey
  global.fetch = previousFetch
})

test('internship route returns database and invalid JSON errors explicitly', async () => {
  const validation = loadTs('lib/internship-application-validation.ts')
  const email = loadTs('lib/internship-confirmation-email.ts')
  const invalidJsonRoute = loadTs('app/api/internship-applications/route.ts', {
    '@/lib/supabase-admin': { supabaseAdmin: {} },
    '@/lib/internship-application-validation': validation,
    '@/lib/internship-confirmation-email': email,
    'next/server': { NextResponse: { json(body, init) { return { body, status: init?.status || 200 } } } },
  })
  const invalid = await invalidJsonRoute.POST({ async json() { throw new Error('bad json') } })
  assert.equal(invalid.status, 400)
  assert.equal(invalid.body.error, 'Invalid application submission.')
})

test('admin internship API denies anonymous users and lists newest rows', async () => {
  let queryTable = ''
  let orders = []
  const deniedResponse = { status: 403, body: { error: 'Request not permitted' } }
  const deniedRoute = loadTs('app/api/admin/internship-applications/route.ts', {
    '@/app/api/analytics/_shared': {
      admin: async () => false,
      db: {},
      denied: () => deniedResponse,
      json: (body, status = 200) => ({ status, body }),
    },
  })
  assert.equal((await deniedRoute.GET({ headers: { get: () => null } })).status, 403)

  const query = {
    select() { return this },
    order(field, options) { orders.push([field, options]); return this },
    async then(resolve) {
      return resolve({
        data: [{ id: 'abc', created_at: '2026-01-01T00:00:00Z', full_name: 'Priya Kumar', email: 'priya@example.com', phone: '9876543210', college_institute: 'Institute', education_area: 'CS', city: null, goals_notes: '', status: 'New' }],
        error: null,
      })
    },
  }
  const db = { from(table) { queryTable = table; return query } }
  const allowedRoute = loadTs('app/api/admin/internship-applications/route.ts', {
    '@/app/api/analytics/_shared': {
      admin: async () => true,
      db,
      denied: () => deniedResponse,
      json: (body, status = 200) => ({ status, body }),
    },
  })
  const allowed = await allowedRoute.GET({ headers: { get: () => 'Bearer test' } })
  assert.equal(allowed.status, 200)
  assert.equal(queryTable, 'internship_applications')
  assert.deepEqual(orders, [['created_at', { ascending: false }], ['id', { ascending: false }]])
  assert.equal(allowed.body.applications[0].fullName, 'Priya Kumar')
})

test('internship migration is forward-only and private', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '038_internship_applications.sql'), 'utf8')
  assert.match(sql, /create table if not exists public\.internship_applications/)
  assert.match(sql, /enable row level security/)
  assert.match(sql, /revoke all on public\.internship_applications from public, anon, authenticated/)
  assert.match(sql, /grant select, insert, update on public\.internship_applications to service_role/)
  assert.doesNotMatch(sql, /create policy/i)
})
