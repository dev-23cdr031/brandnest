const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync('components/meet/join-result.ts', 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const exportsObject = {}
vm.runInNewContext(code, { exports: exportsObject })
const { validJoinResult } = exportsObject
const valid = { appId: 'vpaas-magic-cookie-1234', roomName: 'room_123', jwt: 'token', host: false }

test('accepts a bounded provider result with server-supplied host status', () => {
  assert.equal(validJoinResult(valid), true)
  assert.equal(validJoinResult({ ...valid, host: true }), true)
  assert.equal(validJoinResult({ ...valid, host: 'true' }), false)
  assert.equal(validJoinResult({ ...valid, jwt: '' }), false)
})

test('rejects script path and room path injection', () => {
  for (const appId of ['../other', 'evil.example/x', 'foo%2fbar', '', 'a'.repeat(129)]) {
    assert.equal(validJoinResult({ ...valid, appId }), false)
  }
  for (const roomName of ['../room', 'foo/bar', 'foo?bar', '']) {
    assert.equal(validJoinResult({ ...valid, roomName }), false)
  }
})
