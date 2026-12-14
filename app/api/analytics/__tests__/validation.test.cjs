const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, '..', '_shared.ts'), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
const exportsObject = {}
const mocks = {
  'server-only': {},
  'next/server': {},
  '@/lib/supabase-admin': { supabaseAdmin: null },
  '@/lib/roles': { isAdminEmail: () => false },
  '@/lib/services': { services: [{ slug: 'design' }] },
  '@/lib/analytics/types': { EVENT_TYPES: ['page_view', 'click', 'conversion'] },
}
vm.runInNewContext(compiled, { exports: exportsObject, require: name => mocks[name] || require(name), process, Buffer, URL, Date })
const { validateEvents, InputError, safePath, privacyBlocked, sameOrigin } = exportsObject
const event = () => ({ id: '08e05736-4628-4ca7-9eaa-27cf9d20e465', page_id: '478edcb4-8121-4840-9bf0-ae85c2c0767d', type: 'click', at: new Date().toISOString(), path: '/contact', data: { x: 0.5, element: 'button-2' } })

test('only public static paths and same-origin requests are accepted', () => {
  assert.equal(safePath('/services/design'), true)
  assert.equal(safePath('/contact?email=private@example.com'), false)
  assert.equal(safePath('/admin'), false)
  const headers = values => ({ get: name => values[name] || null })
  assert.equal(sameOrigin({ headers: headers({ origin: 'https://site.test', host: 'site.test' }) }), true)
  assert.equal(sameOrigin({ headers: headers({ origin: 'https://evil.test', host: 'site.test' }) }), false)
  assert.equal(privacyBlocked({ headers: headers({ 'sec-gpc': '1' }) }), true)
})

test('event validation drops sensitive fields and browser confirmation claims', () => {
  const input = event()
  input.data = { x: 0.5, element: 'private-email-example', email: 'private@example.com', confirmed: true, status: 'active' }
  const output = validateEvents([input])[0]
  assert.deepEqual(JSON.parse(JSON.stringify(output.data)), { x: 0.5, status: 'active' })
})

test('event validation rejects invalid numbers, paths, batches and conversion names', () => {
  const invalid = event()
  invalid.data.x = 2
  assert.throws(() => validateEvents([invalid]), InputError)
  invalid.data = {}
  invalid.path = '/contact?token=secret'
  assert.throws(() => validateEvents([invalid]), InputError)
  assert.throws(() => validateEvents(Array(41).fill(event())), InputError)
  invalid.path = '/contact'
  invalid.type = 'conversion'
  invalid.data = { name: 'private@example.com' }
  assert.throws(() => validateEvents([invalid]), InputError)
})
