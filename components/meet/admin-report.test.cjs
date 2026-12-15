const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync('components/meet/admin-report.ts', 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const exportsObject = {}
vm.runInNewContext(code, { exports: exportsObject })
const { parseAdminReport, fetchAdminReport, cancelAdminRecord } = exportsObject

const meeting = { id: 'm1', title: 'Planning', startsAt: '2026-12-15T10:00:00Z', durationMinutes: 30, status: 'scheduled', hostId: 'host-1' }

test('accepts the exact backend counts and meeting fields', () => {
  const report = { summary: { total: 1, scheduled: 1, cancelled: 0 }, items: [meeting] }
  assert.equal(parseAdminReport(report), report)
  assert.equal(parseAdminReport({ summary: { total: 0, scheduled: 0, cancelled: 0 }, items: [] }).items.length, 0)
})

test('rejects incomplete or inconsistent reports instead of showing invented counts', () => {
  assert.throws(() => parseAdminReport({ summary: { total: 1, scheduled: 0, cancelled: 1 }, items: [meeting] }))
  assert.throws(() => parseAdminReport({ summary: { total: 2, scheduled: 1, cancelled: 1 }, items: [meeting] }))
  assert.throws(() => parseAdminReport({ summary: { total: 1, scheduled: 1, cancelled: 0 }, items: [{ ...meeting, status: 'active' }] }))
  assert.throws(() => parseAdminReport({ summary: { total: 1, scheduled: 1, cancelled: 0 }, items: [{ ...meeting, startsAt: 'invalid' }] }))
})

test('uses the admin report and cancellation endpoints and propagates errors', async () => {
  const calls = []
  const report = { summary: { total: 1, scheduled: 1, cancelled: 0 }, items: [meeting] }
  const request = async (url, options) => {
    calls.push({ url, options })
    return report
  }
  assert.equal(await fetchAdminReport(request), report)
  await cancelAdminRecord(request, 'room/1')
  assert.equal(calls[0].url, '/api/meet/admin')
  assert.equal(calls[1].url, '/api/meet/admin/room%2F1/cancel')
  assert.equal(calls[1].options.method, 'POST')
  await assert.rejects(cancelAdminRecord(async () => { throw new Error('Forbidden') }, 'm1'), /Forbidden/)
})
