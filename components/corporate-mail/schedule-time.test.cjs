const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, 'schedule-time.ts'), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText
const moduleUnderTest = { exports: {} }
new Function('module', 'exports', code)(moduleUnderTest, moduleUnderTest.exports)
const { minimumScheduleLocal, isValidScheduleTime } = moduleUnderTest.exports

test('minimum uses local wall time in positive and negative offsets', () => {
  const originalTimezone = process.env.TZ
  try {
    const now = Date.parse('2026-01-15T12:34:30Z')
    for (const [timezone, expected] of [
      ['Asia/Kolkata', '2026-01-15T18:06'],
      ['America/New_York', '2026-01-15T07:36'],
      ['America/Los_Angeles', '2026-01-15T04:36'],
    ]) {
      process.env.TZ = timezone
      const minimum = minimumScheduleLocal(now)
      assert.equal(minimum, expected)
      assert.ok(isValidScheduleTime(minimum, now))
      assert.ok(!isValidScheduleTime(new Date(new Date(minimum).getTime() - 60_000).toISOString(), now))
    }
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ
    else process.env.TZ = originalTimezone
  }
})

test('minimum rounds up across midnight and rejects stale or invalid selections', () => {
  const originalTimezone = process.env.TZ
  try {
    process.env.TZ = 'Asia/Kolkata'
    const now = Date.parse('2026-01-15T18:29:30Z')
    assert.equal(minimumScheduleLocal(now), '2026-01-16T00:01')
    assert.equal(isValidScheduleTime('2026-01-16T00:01', now), true)
    assert.equal(isValidScheduleTime('2026-01-16T00:00', now), false)
    assert.equal(isValidScheduleTime('not-a-date', now), false)
    assert.equal(isValidScheduleTime('2026-01-16T00:01', now + 60_000), false)
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ
    else process.env.TZ = originalTimezone
  }
})
