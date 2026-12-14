const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, 'recipient-groups.ts'), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const loaded = { exports: {} }
new Function('module', 'exports', code)(loaded, loaded.exports)
const { appendGroupRecipients, groupInputError } = loaded.exports

test('adding a group preserves manual addresses and skips duplicates across To, CC and BCC', () => {
  const original = 'Alice <Alice@example.test>, invalid entry'
  const result = appendGroupRecipients(original, 'copy@example.test', 'hidden@example.test', [
    { email: 'alice@EXAMPLE.test' }, { email: 'copy@example.test' }, { email: 'HIDDEN@example.test' },
    { email: 'new@example.test', name: 'New Person' }, { email: 'NEW@example.test' },
    { email: 'another@example.test', name: 'Last, First' },
  ])
  assert.equal(result.added, 2)
  assert.equal(result.value, `${original}\nNew Person <new@example.test>\nanother@example.test`)
  assert.equal(appendGroupRecipients(original, '', '', [{ email: 'alice@example.test' }]).value, original)
})

test('group validation rejects missing, invalid, duplicate and oversized input', () => {
  assert.ok(groupInputError('', [{ email: 'a@example.test' }]))
  assert.ok(groupInputError('Team', []))
  assert.ok(groupInputError('Team', [{ email: 'bad' }]))
  assert.ok(groupInputError('Team', [{ email: 'a@example.test' }, { email: 'A@example.test' }]))
  assert.ok(groupInputError('Team', Array.from({ length: 101 }, (_, i) => ({ email: `${i}@example.test` }))))
  assert.equal(groupInputError('Team', [{ email: 'a@example.test', name: 'A' }]), null)
})
