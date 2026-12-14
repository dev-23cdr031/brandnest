const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, 'sender-default.ts'), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const moduleUnderTest = { exports: {} }
new Function('module', 'exports', code)(moduleUnderTest, moduleUnderTest.exports)
const { preferredSenderId } = moduleUnderTest.exports

test('preferred sender is selected only when a verified identity exists', () => {
  assert.equal(preferredSenderId([]), '')
  assert.equal(preferredSenderId([{ id: 'one', email: 'noreply@brandnest.in', verified_at: null }]), '')
  assert.equal(preferredSenderId([{ id: 'other', email: 'team@brandnest.in', verified_at: 'date' }]), '')
  assert.equal(preferredSenderId([{ id: 'verified', email: 'NOREPLY@brandnest.in', verified_at: 'date' }]), 'verified')
})
