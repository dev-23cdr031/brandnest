const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const ts = require('typescript')

function loadRoute({ email, role }) {
  let rpcCalls = 0
  const fakeDb = {
    auth: {
      getUser: async (token) => ({
        data: { user: token === 'valid-token' ? { email } : null },
        error: token === 'valid-token' ? null : new Error('invalid token'),
      }),
    },
    rpc: async () => {
      rpcCalls += 1
      return { error: null }
    },
  }
  const imports = {
    'next/server': {
      NextResponse: {
        json: (body, options = {}) => ({ body, status: options.status ?? 200 }),
      },
    },
    '@/lib/roles': {
      getRole: () => role,
      isAdminEmail: (value) => value === 'admin@example.test',
    },
    '@/lib/supabase-admin': { supabaseAdmin: fakeDb },
    '@/lib/weekly-points': {
      getCompetitionDateKey: () => '2027-01-04',
      getCurrentWeekKey: () => '2027-01-04',
      getWeeklyPoints: () => ({}),
    },
    '@/lib/team-prediction': {
      getPredictionAccuracy: () => ({ total: 0, correct: 0, incorrect: 0, accuracy: null, teamWise: {} }),
      hasPredictionChanged: () => false,
      predictWeeklyWinner: () => null,
      predictionModelVersion: 'weighted-v1',
    },
  }
  const source = fs.readFileSync(path.join(__dirname, '..', 'app/api/team-prediction/route.ts'), 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const mod = { exports: {} }
  new Function('require', 'module', 'exports', code)(
    (name) => {
      if (!(name in imports)) throw new Error(`Unexpected import: ${name}`)
      return imports[name]
    },
    mod,
    mod.exports,
  )
  return { route: mod.exports, getRpcCalls: () => rpcCalls }
}

function request(authorization, body = '') {
  return {
    headers: {
      get(name) {
        if (name === 'authorization') return authorization
        if (name === 'content-type') return 'application/json'
        return null
      },
    },
    text: async () => body,
  }
}

test('prediction reads require a valid session and an allowed dashboard role', async () => {
  const unauthorized = loadRoute({ email: null, role: 'customer' })
  assert.equal((await unauthorized.route.GET(request(null))).status, 401)

  const customer = loadRoute({ email: 'customer@example.test', role: 'customer' })
  const denied = await customer.route.GET(request('Bearer valid-token'))
  assert.equal(denied.status, 403)
})

test('only admins can submit score saves or rollover reconciliation', async () => {
  const manager = loadRoute({ email: 'manager@example.test', role: 'hr' })
  const denied = await manager.route.POST(
    request('Bearer valid-token', JSON.stringify({ action: 'reconcile' })),
  )
  assert.equal(denied.status, 403)
  assert.equal(manager.getRpcCalls(), 0)
})
