const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function loadTypescriptModule(relativePath) {
  const source = fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8')
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText
  const loaded = { exports: {} }
  new Function('require', 'module', 'exports', javascript)(require, loaded, loaded.exports)
  return loaded.exports
}

const groups = loadTypescriptModule(path.join('lib', 'corporate-mail', 'recipient-groups.ts'))
const migration = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '029_corporate_mail_centre.sql'), 'utf8')

test('recipient groups trim and normalize recipients, preserve optional names, and reject duplicate addresses', () => {
  assert.equal(groups.normalizeGroupName('  Team updates  '), 'Team updates')
  assert.deepEqual(groups.normalizeGroupRecipients([
    { email: '  TEAM@Example.com ', name: '  Taylor  ' },
    { email: 'other@example.com' },
  ]), [
    { email: 'team@example.com', name: 'Taylor' },
    { email: 'other@example.com' },
  ])
  assert.equal(groups.normalizeGroupRecipients([
    { email: 'team@example.com' }, { email: ' TEAM@example.com ' },
  ]), null)
})

test('recipient groups enforce valid addresses, name controls, and recipient/name size limits', () => {
  assert.equal(groups.normalizeGroupName(' \n '), null)
  assert.equal(groups.normalizeGroupName(`x${'a'.repeat(120)}`), null)
  assert.equal(groups.normalizeGroupName('Team\nupdates'), null)
  assert.equal(groups.normalizeGroupRecipients([]), null)
  assert.equal(groups.normalizeGroupRecipients([{ email: 'not-an-email' }]), null)
  assert.equal(groups.normalizeGroupRecipients([{ email: 'team@example.com', name: 'x'.repeat(121) }]), null)
  assert.equal(groups.normalizeGroupRecipients([{ email: 'team@example.com', name: 'Taylor\nAdmin' }]), null)
  assert.equal(groups.normalizeGroupRecipients(Array.from({ length: 101 }, (_, index) => ({
    email: `member${index}@example.com`,
  }))), null)
  assert.equal(groups.normalizeGroupRecipients(Array.from({ length: 100 }, (_, index) => ({
    email: `member${index}@example.com`,
  }))).length, 100)
})

test('migration persists recipient groups under admin-only RLS and includes mutation audit triggers', () => {
  assert.match(migration, /create table if not exists public\.corporate_mail_groups/)
  assert.match(migration, /alter table public\.corporate_mail_groups enable row level security/)
  assert.match(migration, /corporate_mail_groups[\s\S]*?using \(public\.is_admin\(\)\)/)
  assert.match(migration, /grant select, insert, update, delete on public\.corporate_mail_templates,[\s\S]*?public\.corporate_mail_groups to service_role/)
  assert.match(migration, /'corporate_mail_contacts','corporate_mail_groups','corporate_mail_messages'/)
})

test('recipient group routes use existing admin checks, rate limits, and mutation audit', () => {
  const collectionRoute = fs.readFileSync(path.join(__dirname, '..', 'app', 'api', 'admin', 'corporate-mail', 'groups', 'route.ts'), 'utf8')
  const itemRoute = fs.readFileSync(path.join(__dirname, '..', 'app', 'api', 'admin', 'corporate-mail', 'groups', '[id]', 'route.ts'), 'utf8')
  for (const route of [collectionRoute, itemRoute]) {
    assert.match(route, /requireAdmin/)
    assert.match(route, /allowRequest/)
  }
  assert.match(collectionRoute, /await audit\(actor\.id, 'create', 'recipient_group'/)
  assert.match(itemRoute, /await audit\(actor\.id, 'update', 'recipient_group'/)
  assert.match(itemRoute, /await audit\(actor\.id, 'delete', 'recipient_group'/)
})
