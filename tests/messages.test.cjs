const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function loadMessages() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'lib', 'messages.ts'), 'utf8')
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText
  const loaded = { exports: {} }
  const roles = {
    ADMIN_EMAILS: ['admin@brandnest.test'],
    HR_EMAILS: ['hr@brandnest.test'],
    CRM_EMAILS: [],
    TESTER_EMAILS: [],
    VIDEO_EDITOR_EMAILS: [],
    INFLUENCER_EMAILS: [],
    getRole: email => email === 'admin@brandnest.test' ? 'admin' : email === 'hr@brandnest.test' ? 'hr' : 'customer',
  }
  new Function('require', 'module', 'exports', javascript)(
    id => id === './roles' ? roles : id === './developers' ? { DEVELOPER_EMAILS: ['developer@brandnest.test'] } : require(id),
    loaded,
    loaded.exports,
  )
  return loaded.exports
}

test('messages are visible only to normalized sender or recipient accounts', () => {
  const { isMessageForUser } = loadMessages()
  const message = {
    id: 'm1',
    sender_email: 'Admin@Brandnest.test',
    recipient_email: 'employee@brandnest.test',
    body: 'Hello',
    created_at: '2026-12-24T10:00:00.000Z',
    read_at: null,
  }
  assert.equal(isMessageForUser(message, 'admin@brandnest.test'), true)
  assert.equal(isMessageForUser(message, 'EMPLOYEE@brandnest.test'), true)
  assert.equal(isMessageForUser(message, 'other@brandnest.test'), false)
})

test('message directory includes admin and employee accounts for peer conversations', () => {
  const { getAllUsers } = loadMessages()
  const directory = new Set(getAllUsers().map(user => user.email))
  assert.equal(directory.has('admin@brandnest.test'), true)
  assert.equal(directory.has('hr@brandnest.test'), true)
  assert.equal(directory.has('developer@brandnest.test'), true)
})
