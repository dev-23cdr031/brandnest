const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function loadModule(name) {
  const file = path.join(__dirname, '..', 'lib', `${name}.ts`)
  const source = fs.readFileSync(file, 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const module = { exports: {} }
  const localRequire = (specifier) => specifier.startsWith('./')
    ? loadModule(specifier.slice(2))
    : require(specifier)
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports)
  return module.exports
}

test('creator staff appear in the messaging directory with their roles', () => {
  const roles = loadModule('roles')
  const messages = loadModule('messages')
  const users = messages.getAllUsers()
  for (const [emails, label] of [
    [roles.VIDEO_EDITOR_EMAILS, 'Video Editor'],
    [roles.INFLUENCER_EMAILS, 'Instagram Influencer'],
  ]) {
    for (const email of emails) {
      if (messages.MESSAGE_BLOCKED_EMAILS.includes(email)) continue
      const entries = users.filter((user) => user.email === email.toLowerCase())
      assert.equal(entries.length, 1)
      assert.equal(entries[0].role, label)
    }
  }
})
