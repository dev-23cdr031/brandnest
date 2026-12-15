const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync('components/meet/schedule-readiness.ts', 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const exportsObject = {}
vm.runInNewContext(code, { exports: exportsObject })
const { scheduleReadiness } = exportsObject

test('a failed list load pauses scheduling until a successful retry', () => {
  assert.equal(scheduleReadiness(false, false, false), 'unavailable')
  assert.equal(scheduleReadiness(false, true, false), 'checking')
  assert.equal(scheduleReadiness(true, false, false), 'ready')
  assert.equal(scheduleReadiness(true, false, true), 'saving')
})
