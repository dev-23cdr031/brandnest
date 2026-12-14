const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function loadTypeScript(filePath) {
  const source = fs.readFileSync(path.join(__dirname, '..', filePath), 'utf8')
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const loaded = { exports: {} }
  new Function('require', 'module', 'exports', javascript)(require, loaded, loaded.exports)
  return loaded.exports
}

const { buildResendPayload } = loadTypeScript('supabase/functions/corporate-mail-worker/payload.ts')
const { acquireProviderSlot } = loadTypeScript('supabase/functions/corporate-mail-worker/rate-limit.ts')
const { createLetterPdf } = loadTypeScript('lib/corporate-mail/pdf-letter.ts')
const workerSource = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'functions', 'corporate-mail-worker', 'index.ts'), 'utf8')
const migrationSource = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '029_corporate_mail_centre.sql'), 'utf8')

function payloadInput(overrides = {}) {
  return {
    message: {
      id: 'message-id',
      subject: 'Hello {{first}}',
      delivery_mode: 'standard',
      to_recipients: [{ email: 'to@example.com' }],
      cc_recipients: [{ email: 'cc@example.com' }],
      bcc_recipients: [{ email: 'hidden@example.com' }],
      personalization: [],
    },
    delivery: {
      id: 'delivery-id',
      message_id: 'message-id',
      idempotency_key: 'key',
      recipient: { kind: 'group', email: 'Standard recipient group' },
    },
    sender: { email: 'sender@example.com', name: 'Brandnest' },
    html: '<p>Hello {{first}}</p>',
    text: 'Hello {{first}}',
    attachments: [],
    ...overrides,
  }
}

test('standard delivery preserves To, Cc, and hidden Bcc provider fields with default reply-to', () => {
  const result = buildResendPayload(payloadInput())
  assert.deepEqual(result.to, ['to@example.com'])
  assert.deepEqual(result.cc, ['cc@example.com'])
  assert.deepEqual(result.bcc, ['hidden@example.com'])
  assert.equal(result.reply_to, 'info@brandnest.in')
  assert.equal(result.to.includes('hidden@example.com'), false)
  assert.equal(result.cc.includes('hidden@example.com'), false)
})

test('privacy-safe personalized bulk sends a recipient only to itself and escapes HTML variables', () => {
  const input = payloadInput({
    message: {
      ...payloadInput().message,
      delivery_mode: 'private_bulk',
      cc_recipients: [],
      bcc_recipients: [],
      personalization: [{ recipientEmail: 'to@example.com', variables: { first: '<script>' } }],
    },
    delivery: {
      ...payloadInput().delivery,
      recipient: { kind: 'to', email: 'to@example.com' },
    },
  })
  const result = buildResendPayload(input)
  assert.deepEqual(result.to, ['to@example.com'])
  assert.equal('cc' in result, false)
  assert.equal('bcc' in result, false)
  assert.equal(result.html, '<p>Hello &lt;script&gt;</p>')
  assert.equal(result.reply_to, 'info@brandnest.in')
})

test('worker rejects unsupported mode/recipient combinations instead of silently flattening them', () => {
  const privateWithBcc = payloadInput({
    message: { ...payloadInput().message, delivery_mode: 'private_bulk' },
    delivery: { ...payloadInput().delivery, recipient: { kind: 'to', email: 'to@example.com' } },
  })
  assert.throws(() => buildResendPayload(privateWithBcc), /invalid_private_bulk_delivery/)

  const personalizedStandard = payloadInput({
    message: {
      ...payloadInput().message,
      personalization: [{ recipientEmail: 'to@example.com', variables: { first: 'A' } }],
    },
  })
  assert.throws(() => buildResendPayload(personalizedStandard), /invalid_standard_delivery/)
})

test('provider slot retry waits for the shared database reservation and fails closed on exhaustion', async () => {
  let reservations = 0
  let pauses = 0
  const acquired = await acquireProviderSlot(async () => ++reservations === 3, async milliseconds => {
    assert.equal(milliseconds, 250)
    pauses++
  }, 4)
  assert.equal(acquired, true)
  assert.equal(reservations, 3)
  assert.equal(pauses, 2)

  const denied = await acquireProviderSlot(async () => false, async () => {}, 2)
  assert.equal(denied, false)
})

test('each provider request reserves a shared one-per-second slot before dispatch', () => {
  assert.match(workerSource, /corporate_mail_reserve_resend_slot/)
  assert.match(workerSource, /acquireProviderSlot/)
  assert.match(migrationSource, /corporate_mail_allow_request\('resend:global', 1, 1\)/)
})

test('contact automation is default-off, contact-only, and deduplicated by source row', () => {
  assert.match(migrationSource, /trigger_key text not null unique check \(trigger_key = 'contact_submitted'\)[\s\S]*enabled boolean not null default false/)
  assert.match(migrationSource, /unique \(automation_id, source_message_id\)/)
  assert.match(migrationSource, /where id = p_source_message_id and source = 'contact'/)
  assert.match(migrationSource, /corporate_mail_trigger_contact_automation/)
})

test('worker loads the template needed to validate a queued contact automation', () => {
  const messageQuery = workerSource.match(/from\('corporate_mail_messages'\)\s*\.select\('([^']+)'\)\s*\.eq\('id', messageId\)\.is\('deleted_at', null\)\.single\(\)/)
  assert.ok(messageQuery)
  assert.ok(messageQuery[1].split(',').includes('template_id'))
})

test('local PDF letter generation emits a PDF and rejects unsupported characters', async () => {
  const bytes = await createLetterPdf('Project outline', 'A generic editable letter body.')
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString('ascii'), '%PDF-')
  await assert.rejects(() => createLetterPdf('Letter', 'Unsupported emoji 🚀'), /unsupported_character/)
})
