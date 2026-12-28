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

const validation = loadTs('lib/training-enrollment-validation.ts')

test('training enrollment validation accepts supported modes and focuses', () => {
  const valid = {
    fullName: '  Priya Kumar ',
    email: 'priya@example.com',
    phone: '9876543210',
    college: 'Brandnest Institute',
    educationArea: 'Computer Science',
    trainingFocus: 'AI & Automation',
    mode: 'Online',
    preferredCity: 'Chennai',
    goals: 'Practice building useful workflows.',
  }
  assert.deepEqual(validation.validateTrainingEnrollment(valid), {
    ...valid,
    fullName: 'Priya Kumar',
  })

  for (const change of [
    { email: 'not-an-email' },
    { trainingFocus: 'Cybersecurity' },
    { mode: 'Hybrid' },
  ]) {
    assert.throws(
      () => validation.validateTrainingEnrollment({ ...valid, ...change }),
      validation.TrainingEnrollmentValidationError,
    )
  }
  assert.equal(validation.validateTrainingEnrollment({ ...valid, preferredCity: '' }).preferredCity, '')
})

test('training enrollment migration has constraints and no public insert policy', () => {
  const sql = fs.readFileSync(
    path.join(__dirname, '..', 'supabase', 'migrations', '036_training_enrollments.sql'),
    'utf8',
  )
  assert.match(sql, /training_enrollments/)
  assert.match(sql, /attendance_mode text not null check \(attendance_mode in \('Online', 'Offline'\)\)/)
  assert.match(sql, /status text not null default 'New'/)
  assert.match(sql, /enable row level security/)
  assert.match(sql, /revoke all on public\.training_enrollments from public, anon, authenticated/)
  assert.doesNotMatch(sql, /create policy.*training_enrollments/is)
  const optionalCityMigration = fs.readFileSync(
    path.join(__dirname, '..', 'supabase', 'migrations', '037_optional_training_preferred_city.sql'),
    'utf8',
  )
  assert.match(optionalCityMigration, /alter column preferred_city drop not null/i)
  assert.match(optionalCityMigration, /preferred_city is null or char_length\(preferred_city\)/i)
})

test('training enrollment API stores rows and returns an explicit reference', async () => {
  const previousApiKey = process.env.RESEND_API_KEY
  let insertedTable = ''
  let insertedRow = null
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
                  return { data: { id: '12345678-abcd-efgh' }, error: null }
                },
              }
            },
          }
        },
      }
    },
  }
  if (previousApiKey === undefined) delete process.env.RESEND_API_KEY
  else process.env.RESEND_API_KEY = previousApiKey
  const email = loadTs('lib/training-confirmation-email.ts')
  const route = loadTs('app/api/training-enrollments/route.ts', {
    '@/lib/supabase-admin': { supabaseAdmin },
    '@/lib/training-enrollment-validation': validation,
    '@/lib/training-confirmation-email': email,
    'next/server': {
      NextResponse: {
        json(body, init) {
          return { body, status: init?.status || 200 }
        },
      },
    },
  })
  const request = {
    headers: { get: () => '203.0.113.10' },
    async json() {
      return {
        fullName: 'Priya Kumar',
        email: 'priya@example.com',
        phone: '9876543210',
        college: 'Brandnest Institute',
        educationArea: 'Computer Science',
        trainingFocus: 'Web Development',
        mode: 'Offline',
        preferredCity: '',
        goals: '',
      }
    },
  }

  const response = await route.POST(request)
  assert.equal(response.status, 201)
  assert.equal(insertedTable, 'training_enrollments')
  assert.equal(insertedRow.attendance_mode, 'Offline')
  assert.equal(insertedRow.preferred_city, null)
  assert.deepEqual(response.body, {
    success: true,
    referenceId: 'BN-IPT-12345678',
    emailSent: false,
  })
})

test('training confirmation email escapes candidate data and uses the exact footer', () => {
  const email = loadTs('lib/training-confirmation-email.ts')
  const data = {
    fullName: '<Priya> & Team',
    referenceId: 'BN-IPT-12345678',
    trainingFocus: 'AI & Automation',
    attendanceMode: 'Offline',
    preferredCity: 'Chennai',
  }
  const html = email.trainingConfirmationHtml(data, 'https://www.brandnest.in')
  assert.match(html, /&lt;Priya&gt;/)
  assert.match(html, /AI &amp; Automation/)
  assert.match(html, /₹350/)
  assert.match(html, /14 days/)
  assert.match(html, /Dev Dharrshan · CEO \| Ranjani · CCO \| Priyanka · CAO/)
  assert.match(email.trainingConfirmationText(data), /Dev Dharrshan · CEO \| Ranjani · CCO \| Priyanka · CAO/)
  assert.match(email.trainingConfirmationSubject(), /14-day/)
  const withoutCity = email.trainingConfirmationText({ ...data, preferredCity: '' })
  assert.match(withoutCity, /Preferred city: Not specified/)
})

test('training enrollment email failure preserves saved submission and applicant recipient', async () => {
  const previousApiKey = process.env.RESEND_API_KEY
  const previousFetch = global.fetch
  let recipient = null
  let inserted = false
  const supabaseAdmin = {
    from() {
      return {
        insert(row) {
          inserted = true
          assert.equal(row.full_name, 'Priya Kumar')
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
  process.env.RESEND_API_KEY = 'test-key'
  global.fetch = async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails')
    const body = JSON.parse(init.body)
    recipient = body.to
    assert.equal(body.subject, 'Your 14-day in-plant training application has been received')
    assert.match(body.html, /application receipt/)
    assert.match(body.html, /₹350/)
    assert.match(body.text, /Priyanka · CAO/)
    return { ok: false, status: 503, text: async () => 'test delivery failure' }
  }

  const email = loadTs('lib/training-confirmation-email.ts')
  const route = loadTs('app/api/training-enrollments/route.ts', {
    '@/lib/supabase-admin': { supabaseAdmin },
    '@/lib/training-enrollment-validation': validation,
    '@/lib/training-confirmation-email': email,
    'next/server': {
      NextResponse: {
        json(body, init) {
          return { body, status: init?.status || 200 }
        },
      },
    },
  })
  const request = {
    headers: { get: () => '203.0.113.11' },
    async json() {
      return {
        fullName: 'Priya Kumar',
        email: 'priya@example.com',
        phone: '9876543210',
        college: 'Brandnest Institute',
        educationArea: 'Computer Science',
        trainingFocus: 'AI & Automation',
        mode: 'Online',
        preferredCity: 'Chennai',
        goals: '',
      }
    },
  }
  const response = await route.POST(request)
  assert.equal(inserted, true)
  assert.deepEqual(recipient, ['priya@example.com'])
  assert.equal(response.status, 201)
  assert.deepEqual(response.body, {
    success: true,
    referenceId: 'BN-IPT-12345678',
    emailSent: false,
  })
  if (previousApiKey === undefined) delete process.env.RESEND_API_KEY
  else process.env.RESEND_API_KEY = previousApiKey
  global.fetch = previousFetch
})

test('training enrollment reports confirmation sent when Resend accepts it', async () => {
  const previousApiKey = process.env.RESEND_API_KEY
  const previousFetch = global.fetch
  let recipient = null
  process.env.RESEND_API_KEY = 'test-key'
  global.fetch = async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails')
    recipient = JSON.parse(init.body).to
    return { ok: true, status: 200, text: async () => '' }
  }

  try {
    const supabaseAdmin = {
      from() {
        return {
          insert() {
            return {
              select() {
                return {
                  async single() {
                    return { data: { id: '87654321-abcd' }, error: null }
                  },
                }
              },
            }
          },
        }
      },
    }
    const route = loadTs('app/api/training-enrollments/route.ts', {
      '@/lib/supabase-admin': { supabaseAdmin },
      '@/lib/training-enrollment-validation': validation,
      '@/lib/training-confirmation-email': loadTs('lib/training-confirmation-email.ts'),
      'next/server': {
        NextResponse: {
          json(body, init) {
            return { body, status: init?.status || 200 }
          },
        },
      },
    })
    const response = await route.POST({
      headers: { get: () => '203.0.113.12' },
      async json() {
        return {
          fullName: 'Priya Kumar',
          email: 'priya@example.com',
          phone: '9876543210',
          college: 'Brandnest Institute',
          educationArea: 'Computer Science',
          trainingFocus: 'Web Development',
          mode: 'Online',
          preferredCity: 'Chennai',
          goals: '',
        }
      },
    })

    assert.deepEqual(recipient, ['priya@example.com'])
    assert.equal(response.status, 201)
    assert.equal(response.body.emailSent, true)
  } finally {
    if (previousApiKey === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = previousApiKey
    global.fetch = previousFetch
  }
})

test('admin training enrollments API denies anonymous requests and queries newest rows', async () => {
  let queryTable = ''
  let orderCalls = []
  const deniedResponse = { status: 403, body: { error: 'Request not permitted' } }
  const deniedRoute = loadTs('app/api/admin/training-enrollments/route.ts', {
    '@/app/api/analytics/_shared': {
      admin: async () => false,
      db: {},
      denied: () => deniedResponse,
      failure: (error) => ({ status: 503, body: { error: error.message } }),
      json: (body, status = 200) => ({ status, body }),
    },
  })
  const denied = await deniedRoute.GET({ headers: { get: () => null } })
  assert.equal(denied.status, 403)

  const query = {
    select(fields) {
      assert.match(fields, /full_name/)
      return this
    },
    order(field, options) {
      orderCalls.push([field, options])
      return this
    },
    async then(resolve) {
      return resolve({
        data: [{
          id: 'abc',
          created_at: '2026-01-01T00:00:00Z',
          full_name: 'Priya Kumar',
          email: 'priya@example.com',
          phone: '9876543210',
          college_institute: 'Institute',
          education_area: 'CS',
          training_focus: 'Web Development',
          attendance_mode: 'Online',
          preferred_city: null,
          goals_notes: '',
          status: 'New',
        }],
        error: null,
      })
    },
  }
  const db = {
    from(table) {
      queryTable = table
      return query
    },
  }
  const allowedRoute = loadTs('app/api/admin/training-enrollments/route.ts', {
    '@/app/api/analytics/_shared': {
      admin: async () => true,
      db,
      denied: () => deniedResponse,
      failure: (error) => ({ status: 503, body: { error: error.message } }),
      json: (body, status = 200) => ({ status, body }),
    },
  })
  const allowed = await allowedRoute.GET({ headers: { get: () => 'Bearer test' } })
  assert.equal(allowed.status, 200)
  assert.equal(queryTable, 'training_enrollments')
  assert.deepEqual(orderCalls, [
    ['created_at', { ascending: false }],
    ['id', { ascending: false }],
  ])
  assert.equal(allowed.body.applications[0].fullName, 'Priya Kumar')
  assert.equal(allowed.body.applications[0].preferredCity, null)
})

test('admin training enrollments API returns a contextual error when loading fails', async () => {
  const route = loadTs('app/api/admin/training-enrollments/route.ts', {
    '@/app/api/analytics/_shared': {
      admin: async () => true,
      db: {
        from() {
          throw new Error('private database details')
        },
      },
      denied: () => ({ status: 403 }),
      json: (body, status = 200) => ({ status, body }),
    },
  })
  const originalError = console.error
  console.error = () => {}
  try {
    const response = await route.GET({ headers: { get: () => 'Bearer test' } })
    assert.equal(response.status, 503)
    assert.deepEqual(response.body, {
      error: 'Training applications are temporarily unavailable.',
    })
  } finally {
    console.error = originalError
  }
})
