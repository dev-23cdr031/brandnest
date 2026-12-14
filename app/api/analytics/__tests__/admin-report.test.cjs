const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')
const ts = require('typescript')

test('admin report accepts page-count sorting and rejects unknown sorts', async () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../../admin/analytics/route.ts'), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const calls = []
  class InputError extends Error {}
  const shared = {
    admin: async () => true, rateLimit: async () => true,
    db: { rpc: async (name, args) => { calls.push({ name, args }); return { data: { sessions: [] }, error: null } } },
    json: body => ({ status: 200, body }), denied: () => ({ status: 403 }),
    failure: error => ({ status: error instanceof InputError ? 400 : 503 }), InputError,
  }
  const exports = {}
  vm.runInNewContext(code, { exports, require: name => name === '@/app/api/analytics/_shared' ? shared : require(name), Date, URLSearchParams })
  const request = sort => ({ nextUrl: new URL(`https://site.test/api/admin/analytics?view=report&from=2026-01-01&to=2026-01-02&page=2&sort=${sort}`) })
  assert.equal((await exports.GET(request('pages'))).status, 200)
  assert.equal(calls[0].name, 'analytics_report')
  assert.equal(calls[0].args.p_filters.sort, 'pages')
  assert.equal(calls[0].args.p_filters.page, 2)
  assert.equal((await exports.GET(request('unexpected'))).status, 400)
  assert.equal(calls.length, 1)
})

test('report sort expressions order pages before pagination with deterministic ties', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../../../../supabase/migrations/028_analytics_reports.sql'), 'utf8')
  const pageOrder = source.match(/select \* from s order by ([\s\S]*?)\s+limit 25 offset/i)?.[1]
  const aggregateOrder = source.match(/order by (case when p_filters->>'sort'='pages' then r\.page_count[\s\S]*?)\) from \(/i)?.[1]
  assert.ok(pageOrder)
  assert.ok(aggregateOrder)
  // Execute the report's shared SQL ordering subset against a local in-memory database.
  const script = `
    const assert = require('node:assert/strict');
    const { DatabaseSync } = require('node:sqlite');
    const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    const db = new DatabaseSync(':memory:');
    db.exec('create table s(id text, page_count integer, active_seconds integer, started_at text)');
    const insert = db.prepare('insert into s values(?,?,?,?)');
    for (let i = 0; i < 30; i++) insert.run(String(i).padStart(2,'0'), i % 4, i % 3, '2026-01-' + String(i % 5 + 1).padStart(2,'0'));
    const order = value => value.replaceAll("p_filters->>'sort'", ":filters->>'sort'");
    const filters = JSON.stringify({sort:'pages'});
    const query = (expression, offset) => db.prepare('select id,page_count from s r order by ' + order(expression) + ' limit 25 offset ' + offset).all({filters}).map(row => ({...row}));
    const first = query(input.pageOrder, 0), second = query(input.pageOrder, 25);
    assert.equal(first.length, 25); assert.equal(second.length, 5);
    assert.deepEqual(first, query(input.aggregateOrder, 0));
    assert.deepEqual(second, query(input.aggregateOrder, 25));
    const all = first.concat(second);
    assert.equal(new Set(all.map(row => row.id)).size, 30);
    for (let i = 1; i < all.length; i++) assert.ok(all[i-1].page_count >= all[i].page_count);
    assert.deepEqual(first, query(input.pageOrder, 0));
  `
  const result = spawnSync(process.execPath, ['--experimental-sqlite', '-e', script], { input: JSON.stringify({ pageOrder, aggregateOrder }), encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
})
