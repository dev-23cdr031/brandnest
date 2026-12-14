const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

function load(file, globals = {}, imports = {}) {
  const source = fs.readFileSync(file, 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const exports = {}
  vm.runInNewContext(code, {
    exports,
    require: (name) => {
      if (!(name in imports)) throw new Error(`Unexpected import: ${name}`)
      return imports[name]
    },
    ...globals,
  })
  return exports
}

test('analytics events require consent and respect privacy signals', () => {
  let choice = null
  const emitted = []
  const navigator = { doNotTrack: '0' }
  const client = load(path.join('lib', 'analytics', 'client.ts'), {
    navigator,
    localStorage: { getItem: () => choice },
    window: { dispatchEvent: (event) => emitted.push(event) },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail } },
  })
  client.trackFormResult('contact', true)
  assert.equal(emitted.length, 0)
  choice = 'accepted'
  client.trackFormResult('contact', true)
  assert.equal(emitted.length, 0)
  client.setAnalyticsEnabled(true)
  client.trackFormResult('contact', true)
  assert.equal(emitted.length, 1)
  assert.equal(emitted[0].detail.type, 'form_success')
  assert.deepEqual(JSON.parse(JSON.stringify(emitted[0].detail.data)), { form: 'contact' })
  navigator.globalPrivacyControl = true
  client.trackFormResult('contact', false)
  assert.equal(emitted.length, 1)
  navigator.globalPrivacyControl = false
  navigator.doNotTrack = '1'
  client.trackConversion('login_success')
  assert.equal(emitted.length, 1)
  choice = 'rejected'
  navigator.doNotTrack = '0'
  client.trackConversion('login_success')
  assert.equal(emitted.length, 1)
})

test('eligibility excludes admins and fails closed on auth changes or errors', async () => {
  const { watchAnalyticsEligibility } = load(path.join('lib', 'analytics', 'eligibility.ts'), { setTimeout, clearTimeout })
  const updates = []
  let handler
  let session = null
  let user = null
  let failure = false
  const auth = {
    onAuthStateChange: (callback) => {
      handler = callback
      return { data: { subscription: { unsubscribe() {} } } }
    },
    getSession: async () => ({ data: { session }, error: failure ? new Error('unavailable') : null }),
    getUser: async () => ({ data: { user }, error: null }),
  }
  const watcher = watchAnalyticsEligibility(auth, (email) => email === 'admin@example.test', (allowed) => updates.push(allowed))
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(updates.at(-1), false)
  await settle()
  assert.equal(updates.at(-1), true)
  session = {}
  user = { email: 'admin@example.test' }
  handler('SIGNED_IN', session)
  assert.equal(updates.at(-1), false)
  await settle()
  assert.equal(updates.at(-1), false)
  user = { email: 'customer@example.test' }
  handler('SIGNED_IN', session)
  await settle()
  assert.equal(updates.at(-1), true)
  failure = true
  handler('TOKEN_REFRESHED', session)
  assert.equal(updates.at(-1), false)
  await settle()
  assert.equal(updates.at(-1), false)
  failure = false
  user = { email: '' }
  handler('USER_UPDATED', session)
  await settle()
  assert.equal(updates.at(-1), false)
  session = null
  handler('SIGNED_OUT', null)
  await settle()
  assert.equal(updates.at(-1), true)
  watcher.stop()
})

test('stale auth verification cannot re-enable tracking after an auth transition', async () => {
  const { watchAnalyticsEligibility } = load(path.join('lib', 'analytics', 'eligibility.ts'), { setTimeout, clearTimeout })
  const updates = []
  let handler
  let resolveUser
  const auth = {
    onAuthStateChange: (callback) => {
      handler = callback
      return { data: { subscription: { unsubscribe() {} } } }
    },
    getSession: async () => ({ data: { session: {} }, error: null }),
    getUser: () => new Promise((resolve) => { resolveUser = resolve }),
  }
  const watcher = watchAnalyticsEligibility(auth, (email) => email === 'admin@example.test', (allowed) => updates.push(allowed))
  await new Promise((resolve) => setTimeout(resolve, 20))
  handler('SIGNED_IN', {})
  resolveUser({ data: { user: { email: 'customer@example.test' } }, error: null })
  await Promise.resolve()
  assert.equal(updates.at(-1), false)
  watcher.stop()
})

test('tracker accepts only known public paths without query or fragment', () => {
  const tracker = load(path.join('lib', 'analytics', 'tracker.ts'), {}, {
    '@/lib/services': { services: [{ slug: 'design' }] },
    './client': {},
  })
  assert.equal(tracker.publicAnalyticsPath('/services/design?email=private#section'), '/services/design')
  assert.equal(tracker.publicAnalyticsPath('/login'), '/login')
  assert.equal(tracker.publicAnalyticsPath('/signup'), '/signup')
  assert.equal(tracker.publicAnalyticsPath('/admin'), null)
  assert.equal(tracker.publicAnalyticsPath('/services/private-value'), null)
})
