const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, 'delivery-mode.ts'), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const moduleUnderTest = { exports: {} }
new Function('module', 'exports', code)(moduleUnderTest, moduleUnderTest.exports)
const { deliveryModeError } = moduleUnderTest.exports

test('standard delivery permits CC and BCC', () => {
  assert.equal(deliveryModeError('standard', 'cc@example.test', 'bcc@example.test'), null)
})

test('private bulk rejects CC or BCC without discarding them', () => {
  assert.match(deliveryModeError('private_bulk', 'cc@example.test', ''), /does not support CC or BCC/)
  assert.match(deliveryModeError('private_bulk', '', 'bcc@example.test'), /does not support CC or BCC/)
  assert.equal(deliveryModeError('private_bulk', '  ', ''), null)
})
