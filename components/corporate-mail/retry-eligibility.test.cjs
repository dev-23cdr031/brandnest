const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, 'retry-eligibility.ts'), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const loaded = { exports: {} }
new Function('module', 'exports', code)(loaded, loaded.exports)
const { canRetryFailedMessage } = loaded.exports
const failed = (attempt_count) => ({ status: 'failed', attempt_count })

test('only failed terminal deliveries under the limit can be retried', () => {
  assert.equal(canRetryFailedMessage('failed', [failed(1)]), true)
  assert.equal(canRetryFailedMessage('failed', [failed(0), { status: 'delivered' }]), true)
  assert.equal(canRetryFailedMessage('failed', [failed(1), failed(5)]), false)
  assert.equal(canRetryFailedMessage('failed', [failed(undefined)]), false)
  assert.equal(canRetryFailedMessage('failed', []), false)
  assert.equal(canRetryFailedMessage('delivered', [failed(1)]), false)
})

test('ambiguous and in-flight outcomes never expose retry', () => {
  for (const status of ['unknown', 'queued', 'sending', 'accepted', 'deferred', 'cancelled']) {
    assert.equal(canRetryFailedMessage('failed', [failed(1), { status }]), false)
  }
  assert.equal(canRetryFailedMessage('unknown', [failed(1)]), false)
})
