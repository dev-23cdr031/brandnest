const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const migration = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '029_corporate_mail_centre.sql'), 'utf8')
const templateSource = fs.readFileSync(path.join(__dirname, '..', 'lib', 'corporate-mail', 'brandnest-template.ts'), 'utf8')
const compiledTemplate = ts.transpileModule(templateSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText
const template = { exports: {} }
new Function('require', 'module', 'exports', compiledTemplate)(require, template, template.exports)
const source = fs.readFileSync(path.join(__dirname, '..', 'lib', 'corporate-mail', 'html.ts'), 'utf8')
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText
const loaded = { exports: {} }
new Function('require', 'module', 'exports', javascript)(
  (id) => id === './brandnest-template' ? template.exports : require(id), loaded, loaded.exports,
)

test('Brandnest design survives email sanitization and keeps preview image privacy', () => {
  const html = loaded.exports.sanitizeEmailHtml(template.exports.brandnestCorporateHtml)
  assert.match(html, /src="https:\/\/brandnest\.in\/corporate-mail-logo\.png"/)
  assert.equal(fs.readFileSync(path.join(__dirname, '..', 'public', 'corporate-mail-logo.png')).subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  for (const name of ['Dev Dharrshan', 'Ranjani', 'Manju Sri']) {
    assert.ok(html.includes(name))
    assert.ok(template.exports.brandnestCorporateText.includes(name))
  }
  const preview = loaded.exports.sanitizePreviewHtml(template.exports.brandnestCorporateHtml)
  assert.doesNotMatch(preview, /src=/)
  assert.match(preview, /Brandnest logo/)
})

test('selected template content is retained inside one branded design and plain-text footer', () => {
  const { brandnestHtmlForBody, brandnestTextForBody } = template.exports
  const html = brandnestHtmlForBody('<p>Dear {{employee_name}}, thank you.</p>')
  const text = brandnestTextForBody('Dear {{employee_name}}, thank you.')
  assert.match(html, /Dear \{\{employee_name\}\}, thank you\./)
  assert.match(html, /corporate-mail-logo\.png/)
  for (const name of ['Dev Dharrshan', 'Ranjani', 'Manju Sri']) {
    assert.ok(html.includes(name))
    assert.ok(text.includes(name))
  }
  assert.equal(brandnestHtmlForBody(html), html)
  assert.equal(brandnestTextForBody(text), text)
})

test('preview embeds only the trusted local logo and blocks other images', () => {
  const input = `<img src="${template.exports.brandnestLogoUrl}" alt="Brandnest logo"><img src="https://tracker.example/pixel"><img src="data:image/png;base64,ZXZpbA==">`
  const safeLogo = 'data:image/png;base64,cG5n'
  const preview = loaded.exports.sanitizePreviewHtml(input, safeLogo)
  assert.equal((preview.match(/src=/g) || []).length, 1)
  assert.match(preview, /src="data:image\/png;base64,cG5n"/)
  assert.doesNotMatch(preview, /tracker|ZXZpbA/)
  assert.doesNotMatch(loaded.exports.sanitizePreviewHtml(input, 'https://tracker.example'), /src=/)
})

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
