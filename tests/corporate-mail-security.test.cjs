const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const migration = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '029_corporate_mail_centre.sql'), 'utf8')
const source = fs.readFileSync(path.join(__dirname, '..', 'lib', 'corporate-mail', 'html.ts'), 'utf8')
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText
const loaded = { exports: {} }
new Function('require', 'module', 'exports', javascript)(require, loaded, loaded.exports)

test('migration seeds the complete editable built-in template library without overwriting edits', () => {
  const rows = [...migration.matchAll(/\('([a-z-]+)', true, '([^']+)',/g)]
  assert.deepEqual(rows.map((match) => [match[1], match[2]]), [
    ['termination', 'Termination Mail'],
    ['company-relieving', 'Company Relieving Mail'],
    ['good-performance', 'Good Performance Mail'],
    ['weekly-winner', 'Weekly Winner Mail'],
    ['overall-winner', 'Overall Winner Mail'],
    ['disciplinary-action', 'Disciplinary Action Mail'],
    ['suspension', 'Suspension Mail'],
    ['dismissal', 'Dismissal Mail'],
    ['need-for-improvement', 'Need for Improvement Mail'],
    ['warning', 'Warning Mail'],
    ['appreciation', 'Appreciation Mail'],
    ['offer-letter', 'Offer Letter Mail'],
    ['internship-completion', 'Internship Completion Mail'],
    ['company-announcement', 'Company Announcement Mail'],
  ])
  assert.match(migration, /on conflict \(template_key\) do nothing;/i)
  assert.match(migration, /'Company Announcement Mail',[\s\S]*?false\)/)
  assert.match(migration, /'Disciplinary Action Mail',[\s\S]*?true\)/)
  assert.match(migration, /corporate_mail_builtin_template_guard/)
})

test('email HTML strips active content and unsafe URL schemes', () => {
  const result = loaded.exports.sanitizeEmailHtml(
    '<p onclick="alert(1)">hello<script>steal()</script><a href="javascript:alert(1)">open</a></p>',
  )
  assert.doesNotMatch(result, /script|onclick|javascript:/i)
  assert.match(result, /hello/)
})

test('outgoing email retains HTTPS and mailto links but strips unsafe anchor schemes', () => {
  const result = loaded.exports.sanitizeEmailHtml(
    '<a href="https://brandnest.in/contact">web</a><a href="mailto:info@brandnest.in">email</a><a href="javascript:alert(1)">unsafe</a>',
  )
  assert.match(result, /<a href="https:\/\/brandnest\.in\/contact"[^>]*>web<\/a>/)
  assert.match(result, /<a href="mailto:info@brandnest\.in"[^>]*>email<\/a>/)
  assert.doesNotMatch(result, /javascript:/i)
  assert.match(result, /unsafe/)
})

test('preview HTML removes links and remote image sources', () => {
  const result = loaded.exports.sanitizePreviewHtml(
    '<a href="https://attacker.example">open</a><a href="javascript:alert(1)">unsafe</a><img src="https://tracker.example/pixel" alt="logo"><iframe src="https://attacker.example"></iframe>',
  )
  assert.doesNotMatch(result, /href=|src=|iframe|attacker|tracker|javascript:/i)
  assert.match(result, /logo/)
  assert.match(result, /open/)
  assert.match(result, /unsafe/)
})
