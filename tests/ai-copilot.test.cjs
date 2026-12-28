const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function loadTs(relativePath, mocks = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8')
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText
  const loaded = { exports: {} }
  new Function('require', 'module', 'exports', javascript)(
    (id) => Object.prototype.hasOwnProperty.call(mocks, id) ? mocks[id] : require(id),
    loaded,
    loaded.exports,
  )
  return loaded.exports
}

test('strict payment parsing rejects malformed, signed, and scientific amounts', () => {
  const analytics = loadTs('lib/ai-copilot/analytics.ts', {
    'server-only': {},
    '@/lib/supabase-admin': { supabaseAdmin: null },
  })
  assert.equal(analytics.parseStrictAmount('1250'), 1250)
  assert.equal(analytics.parseStrictAmount('1250.50'), 1250.5)
  assert.equal(analytics.parseStrictAmount('0.00'), 0)
  for (const value of [' 1250', '1250 ', '1,250', '-10', '+10', '1e3', '12.345', 'abc', null, 1250]) {
    assert.equal(analytics.parseStrictAmount(value), null)
  }
})

test('action validation only accepts fixed intents and date ranges', () => {
  const validation = loadTs('lib/ai-copilot/validation.ts')
  const analytics = loadTs('lib/ai-copilot/analytics.ts', {
    'server-only': {},
    '@/lib/supabase-admin': { supabaseAdmin: null },
  })
  assert.equal(validation.classifyAction('finance'), 'finance')
  assert.equal(validation.classifyAction('DROP TABLE orders'), null)
  assert.equal(validation.validateConversationId('not-a-uuid'), null)
  assert.equal(validation.normalizeQuestion('  How many leads?\n'), 'How many leads?')
  assert.equal(validation.normalizeQuestion(' '.repeat(501)), null)
  assert.equal(validation.inferAction('How is CRM team performance?'), 'overview')
  assert.equal(validation.inferAction('How much income was collected?'), 'finance')
  assert.equal(validation.inferAction('What revenue is due?'), 'finance')
  assert.equal(validation.inferAction('Show employee tasks and attendance'), 'overview')
  assert.equal(validation.unavailableQuestionDomain('List employee tasks and performance'), 'Employee tasks and performance')
  assert.equal(validation.unavailableQuestionDomain('How is lead follow-up going?'), 'Lead follow-up and conversion')
  assert.equal(validation.unavailableQuestionDomain('Who are the project names?'), 'Employee and project names')
  assert.equal(validation.unavailableQuestionDomain('Show me the projects'), 'Employee and project names')
  assert.equal(validation.unavailableQuestionDomain('Show project status counts'), null)
  assert.equal(validation.unavailableQuestionDomain('What are the expenses?'), 'Expenses')
  assert.equal(validation.unavailableQuestionDomain('How much did we spend this month?'), 'Expenses')
  assert.equal(validation.unavailableQuestionDomain('Who is absent today?'), 'Attendance')
  assert.equal(validation.unavailableQuestionDomain('Which employees are late or irregular with attendance?'), 'Attendance')
  assert.equal(validation.unavailableQuestionDomain('How many late payments are there?'), null)
  assert.equal(validation.unavailableQuestionDomain('Who has not submitted employee reports?'), 'Report submissions')
  assert.equal(validation.unavailableQuestionDomain('Are any projects delayed or overdue?'), 'Project deadlines and delays')
  assert.equal(validation.unavailableQuestionDomain('Are any projects late?'), 'Project deadlines and delays')
  assert.equal(validation.unavailableQuestionDomain('What is the deadline status for projects?'), 'Project deadlines and delays')
  assert.equal(validation.unavailableQuestionDomain('Which teams have pending work?'), 'Team and department performance')
  assert.equal(validation.unavailableQuestionDomain('Which ones?', ['overview', 'projects']), 'Employee and project names')
  assert.equal(validation.unavailableQuestionDomain('Which ones?', ['finance']), null)
  assert.equal(validation.unavailableQuestionDomain('Who has completed the most tasks?'), 'Employee tasks and performance')
  assert.equal(validation.unavailableQuestionDomain('How is department performance?'), 'Team and department performance')
  assert.equal(validation.inferTimeframe('How many payments today?'), 'today')
  assert.equal(validation.inferTimeframe('How much income this month?'), 'thisMonth')
  assert.equal(validation.inferTimeframe('Compare the last 7 days'), '7d')
  assert.equal(validation.inferTimeframe('Show the last 30 days'), '30d')
  assert.equal(validation.inferTimeframe('Show the last 90 days'), '90d')
  assert.equal(validation.inferTimeframe('Show all time'), 'all')
  assert.equal(validation.inferTimeframe('Summarize operations'), null)
  assert.deepEqual(['today', 'thisMonth', '7d', '30d', '90d', 'all'].map(value => analytics.validateDateRange(value)), ['today', 'thisMonth', '7d', '30d', '90d', 'all'])
  assert.throws(() => analytics.validateDateRange('this-year'), /INVALID_DATE_RANGE/)
  assert.match(validation.fixedActionPrompt('finance'), /Never call these revenue or infer a currency/)
  assert.match(validation.fixedActionPrompt('finance'), /amount_due total is all-time/)
  assert.match(validation.fixedActionPrompt('finance'), /Payment status counts are all-time/)
})

test('answer numeric claims and reporting windows must match the supplied snapshot', () => {
  const validation = loadTs('lib/ai-copilot/validation.ts')
  const snapshot = {
    range: '30d',
    generatedAt: '2026-12-22T11:00:00.000Z',
    finance: { status: 'verified', totalDue: 1250.5, totalPaid: 950, duePeriod: 'all_time' },
    leadIntake: { status: 'verified', count: 3 },
  }
  assert.equal(validation.answerMatchesSnapshot('Due is 1,250.50 and paid is 950.', snapshot, '30d'), true)
  assert.equal(validation.answerMatchesSnapshot('There were 3 leads in the last 30 days.', snapshot, '30d'), true)
  assert.equal(validation.answerMatchesSnapshot('There were 4 leads.', snapshot, '30d'), false)
  assert.equal(validation.answerMatchesSnapshot('There were 3 leads in the last 7 days.', snapshot, '30d'), false)
  assert.equal(validation.answerMatchesSnapshot('There were 3 leads in the last 30 calendar days, compared with 3 last 7 days.', snapshot, '30d'), false)
  assert.equal(validation.answerMatchesSnapshot('As of 2026-12-22, there were 3 leads.', snapshot, '30d'), true)
  assert.equal(validation.answerMatchesSnapshot('As of today, there were 3 leads over the last 30 days.', snapshot, '30d'), true)
  assert.equal(validation.answerMatchesSnapshot('As of 2026-12-21, there were 3 leads.', snapshot, '30d'), false)
  assert.equal(validation.answerMatchesSnapshot('Project Apollo has 3 items.', snapshot, '30d'), false)
  assert.equal(validation.answerMatchesSnapshot('There are three leads.', snapshot, '30d'), true)
  assert.equal(validation.answerMatchesSnapshot('There are four leads.', snapshot, '30d'), false)
  assert.equal(validation.answerMatchesSnapshot('The total is 1.25k.', { ...snapshot, leadIntake: { status: 'verified', count: 1250 } }, '30d'), true)
  assert.equal(validation.answerMatchesSnapshot('The total is 1.250,50.', { total: 1250.5 }, 'all'), true)
  assert.equal(validation.answerMatchesSnapshot('The total is 1,23,456.', { total: 123456 }, 'all'), true)
  assert.equal(validation.answerMatchesSnapshot('The total is 1,250.50 USD.', snapshot, '30d'), false)
  assert.equal(validation.answerMatchesSnapshot('Amount due in the last 30 days was 1,250.50.', snapshot, '30d'), false)
  assert.equal(validation.answerMatchesSnapshot('All-time amount due is 1,250.50; amount paid in the last 30 days was 950.', snapshot, '30d'), true)
})

test('answer verification scopes metrics, accepts selected-period dates, and rejects unsupported claims', () => {
  const validation = loadTs('lib/ai-copilot/validation.ts')
  const snapshot = {
    range: 'thisMonth',
    generatedAt: '2026-12-22T11:00:00.000Z',
    finance: {
      status: 'verified', totalDue: 250, totalPaid: 75, records: 2,
      duePeriod: 'all_time', paidPeriod: 'thisMonth', currency: 'unknown',
      statuses: { Paid: 1, Pending: 1 },
    },
    leadIntake: { status: 'verified', count: 3, contact: 2, wizard: 1, other: 0 },
    crm: { status: 'verified', recordCount: 5, statuses: {} },
    projects: { status: 'verified', count: 4, statuses: { Active: 2, Completed: 2 } },
    orders: { status: 'verified', count: 7, statuses: { New: 3, Completed: 4 } },
    unavailable: [],
  }
  const overviewQuestion = 'Give me a verified operational overview'
  assert.equal(validation.answerMatchesSnapshot(
    'Overview: 3 lead submissions, 7 orders, and 4 projects. Recorded payments are reported separately.',
    snapshot,
    'thisMonth',
    overviewQuestion,
  ), true)
  assert.equal(validation.answerMatchesSnapshot(
    'There were 7 orders in the selected month.',
    snapshot,
    'thisMonth',
    'How many orders have we received?',
  ), true)
  assert.equal(validation.answerMatchesSnapshot(
    'The Project Status overview shows 4 records. Employee Performance data is unavailable.',
    snapshot,
    'thisMonth',
    overviewQuestion,
  ), true)
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'Project Apollo has 4 records.',
    snapshot,
    'thisMonth',
    overviewQuestion,
  ).reason, 'unsupported_entity_name')
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'There were 3 orders.',
    snapshot,
    'thisMonth',
    'How many orders have we received?',
  ).reason, 'unsupported_number')
  assert.equal(validation.answerMatchesSnapshot(
    'There were 3 leads received in December 2026.',
    snapshot,
    'thisMonth',
    'How many leads did we receive this month?',
  ), true)
  assert.equal(validation.answerMatchesSnapshot(
    'Amount due is 250 all-time; amount paid is 75 this month. Currency is unknown.',
    snapshot,
    'thisMonth',
    'What are our recorded project payments?',
  ), true)
  assert.equal(validation.answerMatchesSnapshot(
    'Amount due is 250 all-time, amount paid is 75 this month.',
    snapshot,
    'thisMonth',
    'What are our recorded project payments?',
  ), true)
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'Amount due is 75 all-time; amount paid is 250 this month.',
    snapshot,
    'thisMonth',
    'What are our recorded project payments?',
  ).reason, 'unsupported_metric_value')
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'Amount paid is 75 USD.',
    snapshot,
    'thisMonth',
    'What are our recorded project payments?',
  ).reason, 'unsupported_currency')
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'Amount due is 250 this month.',
    snapshot,
    'thisMonth',
    'What are our recorded project payments?',
  ).reason, 'invalid_due_period')
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'Orders generated revenue of 7.',
    snapshot,
    'thisMonth',
    'How many orders have we received?',
  ).reason, 'unsupported_order_revenue')
  assert.equal(validation.answerMatchesSnapshot(
    'Order prices are not revenue; the verified order count is 7.',
    snapshot,
    'thisMonth',
    'How many orders have we received?',
  ), true)
  assert.equal(validation.answerMatchesSnapshot(
    'During the last 30 days, there were 7 orders.',
    snapshot,
    '30d',
    'Give me an overview for the last 30 days.',
  ), true)
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'There were 30 orders during the last 30 days.',
    snapshot,
    '30d',
    'How many orders have we received in the last 30 days?',
  ).reason, 'unsupported_number')
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'There were 7 orders last month.',
    snapshot,
    '30d',
    'Give me an overview for the last 30 days.',
  ).reason, 'unsupported_reporting_period')
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'This month, there were 7 orders.',
    snapshot,
    '30d',
    overviewQuestion,
  ).reason, 'wrong_reporting_period')
  assert.equal(validation.answerMatchesSnapshot(
    'There were 7 orders in the last 30 days, as of today.',
    snapshot,
    '30d',
    overviewQuestion,
  ), true)

  const missingOrders = { ...snapshot, orders: { status: 'unavailable', count: null, statuses: {} } }
  assert.equal(validation.answerMatchesSnapshot(
    'Order counts are unavailable in the verified data.',
    missingOrders,
    'thisMonth',
    'How many orders have we received?',
  ), true)
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'There were zero orders.',
    missingOrders,
    'thisMonth',
    'How many orders have we received?',
  ).reason, 'unavailable_aggregate')
  const partialOrders = {
    ...snapshot,
    orders: { status: 'partial', count: 10_000, statuses: { New: 10_000 }, truncated: true },
  }
  assert.equal(validation.verifyAnswerAgainstSnapshot(
    'There were 10,000 orders.',
    partialOrders,
    'thisMonth',
    'How many orders have we received?',
  ).reason, 'partial_aggregate_not_disclosed')
  assert.equal(validation.answerMatchesSnapshot(
    'At least 10,000 orders were retrieved; coverage is partial.',
    partialOrders,
    'thisMonth',
    'How many orders have we received?',
  ), true)
})

test('provider prompt includes the sanitized current question and only the supplied aggregate context', () => {
  const validation = loadTs('lib/ai-copilot/validation.ts')
  const prompt = validation.buildProviderPrompt(
    'Email alex@example.com or call +1 (415) 555-0132 about collected payments today since 2026-12-22',
    'finance',
    { finance: { totalPaid: 12, currency: 'unknown' } },
    ['finance'],
    'today',
  )
  assert.match(prompt, /Sanitized current question: Email \[redacted email\] or call \[redacted phone\] about collected payments today since 2026-12-22/)
  assert.match(prompt, /Selected reporting window: today \(UTC\)/)
  assert.match(prompt, /Fixed action: Explain only the recorded project payment aggregates/)
  assert.match(prompt, /"totalPaid":12/)
  assert.match(prompt, /Prior topics \(fixed categories only\): Recorded project payments/)
  assert.doesNotMatch(prompt, /alex@example\.com|415\) 555-0132/)
  const rollingWindowPrompt = validation.buildProviderPrompt(
    'Give me a verified operational overview',
    'overview',
    { range: '30d', orders: { count: 7 } },
    [],
    '30d',
  )
  assert.match(rollingWindowPrompt, /Selected reporting window: the last 30 calendar days, including today \(UTC\)/)
  assert.match(rollingWindowPrompt, /do not say "this month" for a rolling-days window/)

  const route = fs.readFileSync(path.join(__dirname, '..', 'app', 'api', 'admin', 'ai-copilot', 'route.ts'), 'utf8')
  assert.match(route, /parts:\s*\[\{ text: buildProviderPrompt\(question \|\| actionLabels\[action\], action, data, priorTopics, range\) \}\]/)
  assert.match(route, /range = inferTimeframe\(question \|\| ''\) \|\| range/)
  assert.match(route, /\.select\('content'\)[\s\S]*?\.eq\('role', 'user'\)/)
  assert.doesNotMatch(route, /\.eq\('role', 'assistant'\)/)
  assert.doesNotMatch(route, /contents:\s*\[\s*\{ role: 'assistant'/)
})

test('Gemini provider errors are categorized and response text is parsed safely', () => {
  const provider = loadTs('lib/ai-copilot/provider.ts')
  assert.equal(provider.GEMINI_MODEL, 'gemini-3-flash-preview')
  assert.match(provider.GEMINI_GENERATE_CONTENT_URL, /v1beta\/models\/gemini-3-flash-preview:generateContent$/)
  assert.equal(provider.classifyGeminiHttpError(400).category, 'invalid_request')
  assert.equal(provider.classifyGeminiHttpError(401).category, 'authentication_or_permission')
  assert.equal(provider.classifyGeminiHttpError(403).category, 'authentication_or_permission')
  assert.equal(provider.classifyGeminiHttpError(404).category, 'model_or_endpoint_unavailable')
  assert.equal(provider.classifyGeminiHttpError(429).category, 'rate_limit_or_quota')
  assert.equal(provider.classifyGeminiHttpError(429).responseStatus, 503)
  assert.equal(provider.classifyGeminiHttpError(500).category, 'provider_unavailable')
  assert.equal(provider.classifyGeminiHttpError(503).category, 'provider_unavailable')
  assert.equal(provider.classifyGeminiHttpError(418).category, 'provider_error')
  assert.deepEqual(provider.parseGeminiTextResponse({
    candidates: [{ content: { parts: [{ text: ' Grounded answer.' }] } }],
  }), { text: 'Grounded answer.', emptyCategory: null })
  assert.equal(provider.parseGeminiTextResponse({ promptFeedback: { blockReason: 'SAFETY' } }).emptyCategory, 'prompt_blocked')
  assert.equal(provider.parseGeminiTextResponse({ candidates: [{ finishReason: 'MAX_TOKENS' }] }).emptyCategory, 'max_tokens')
})

test('audit failures are surfaced and supplied conversations are owner-checked before audit calls', async () => {
  const routePath = path.join(__dirname, '..', 'app', 'api', 'admin', 'ai-copilot', 'route.ts')
  const routeSource = fs.readFileSync(routePath, 'utf8')
  const ownedCheck = routeSource.indexOf("const owned = await supabaseAdmin")
  const apiKeyCheck = routeSource.indexOf("const apiKey = process.env.GEMINI_API_KEY")
  const missingKeyAudit = routeSource.indexOf("recordAudit(actor.id, action, range, 'configuration_unavailable', conversationId)")
  assert.ok(ownedCheck >= 0 && ownedCheck < apiKeyCheck && apiKeyCheck < missingKeyAudit)
  assert.match(routeSource, /if \(result\.error\) throw new Error\('AUDIT_WRITE_FAILED'\)/)
  assert.match(routeSource, /code: 'audit_unavailable'[\s\S]*?Copilot audit could not be recorded/)

  const validation = loadTs('lib/ai-copilot/validation.ts')
  const route = loadTs('app/api/admin/ai-copilot/route.ts', {
    'next/server': {},
    '@/lib/corporate-mail/server': {},
    '@/lib/supabase-admin': {
      supabaseAdmin: {
        from() {
          return { insert: async () => ({ error: { message: 'audit insert failed' } }) }
        },
      },
    },
    '@/lib/ai-copilot/analytics': {},
    '@/lib/ai-copilot/provider': loadTs('lib/ai-copilot/provider.ts'),
    '@/lib/ai-copilot/validation': validation,
  })
  await assert.rejects(route.recordAudit('owner', 'overview', 'today', 'success', null), /AUDIT_WRITE_FAILED/)
})

test('unavailable-domain questions bypass Gemini, save chat history, and surface metadata update errors', async () => {
  const validation = loadTs('lib/ai-copilot/validation.ts')
  const makeRoute = (metadataFails, writes, audits, message = 'What is the attendance rate?', previousMessages = [], conversationId = null, dataSnapshot = null, requestedAction = null) => loadTs('app/api/admin/ai-copilot/route.ts', {
    'next/server': {},
    '@/lib/corporate-mail/server': {
      allowRequest: async () => true,
      denied: (status = 403) => ({ status }),
      InputError: class InputError extends Error {},
      isObject: value => Boolean(value && typeof value === 'object' && !Array.isArray(value)),
      json: (body, status = 200) => ({ body, status }),
      readJson: async () => ({ message, ...(requestedAction ? { action: requestedAction } : {}), ...(conversationId ? { conversationId } : {}) }),
      requireAdmin: async () => ({ id: 'user-1' }),
      sameOrigin: () => true,
    },
    '@/lib/supabase-admin': {
      supabaseAdmin: {
        from(table) {
          let inserted = false
          let updated = false
          const query = {
            insert(payload) {
              inserted = true
              if (table === 'brandnest_ai_messages') writes.push(payload)
              if (table === 'brandnest_ai_audit') audits.push(payload)
              return this
            },
            select() { return this },
            maybeSingle: async () => ({
              data: updated && metadataFails ? null : { id: '00000000-0000-4000-8000-000000000001' },
              error: null,
            }),
            update() { updated = true; return this },
            eq() { return this },
            order() { return this },
            limit() { return this },
            then(resolve) {
              const error = table === 'brandnest_ai_conversations' && metadataFails ? { message: 'metadata update failed' } : null
              const data = table === 'brandnest_ai_messages' && !inserted ? previousMessages : undefined
              return Promise.resolve({ data, error }).then(resolve)
            },
          }
          return query
        },
      },
    },
    '@/lib/ai-copilot/analytics': {
      getCopilotData: async range => dataSnapshot || ({
        range, generatedAt: '2026-12-22T11:00:00.000Z',
        finance: { status: 'unavailable' }, leadIntake: { status: 'unavailable' },
        crm: { status: 'unavailable' }, projects: { status: 'unavailable' }, orders: { status: 'unavailable' },
        unavailable: [
          { domain: 'Attendance', reason: 'No verified attendance ledger is present in the deployed schema.' },
          { domain: 'Report submissions', reason: 'No verified submission-tracking table is present.' },
          { domain: 'Project deadlines and delays', reason: 'No verified deadline-tracking data is present.' },
          { domain: 'Team and department performance', reason: 'No verified team or department performance records or scoped analytics are present.' },
          { domain: 'Employee and project names', reason: 'The aggregate API supplies counts and statuses only; it contains no verified employee or project names.' },
        ],
      }),
      validateDateRange: value => value === undefined ? '30d' : value,
    },
    '@/lib/ai-copilot/provider': loadTs('lib/ai-copilot/provider.ts'),
    '@/lib/ai-copilot/validation': validation,
  })

  const previousFetch = global.fetch
  const previousApiKey = process.env.GEMINI_API_KEY
  let fetchCalls = 0
  global.fetch = async () => { fetchCalls += 1; throw new Error('Gemini must not be called') }
  try {
    const writes = []
    const audits = []
    const route = makeRoute(false, writes, audits)
    const response = await route.POST({ url: 'https://brandnest.test/api/admin/ai-copilot' })
    assert.equal(response.status, 200)
    assert.match(response.body.answer, /No verified attendance ledger/)
    assert.deepEqual(writes.map(item => item.role), ['user', 'assistant'])
    assert.equal(audits[0].metadata.provider, 'none')
    assert.equal(fetchCalls, 0)

    const projectStatusSnapshot = {
      range: '30d',
      generatedAt: '2026-12-24T12:00:00.000Z',
      finance: { status: 'unavailable' },
      leadIntake: { status: 'unavailable' },
      crm: { status: 'unavailable' },
      projects: {
        status: 'verified',
        count: 3,
        statuses: { Active: 2, Completed: 1 },
        note: 'Current status counts; due_day is not used for deadlines',
      },
      orders: { status: 'unavailable' },
      unavailable: [],
    }
    const projectWrites = []
    const projectAudits = []
    const projectRoute = makeRoute(
      false,
      projectWrites,
      projectAudits,
      'Show project status counts',
      [],
      null,
      projectStatusSnapshot,
      'projects',
    )
    const projectResponse = await projectRoute.POST({ url: 'https://brandnest.test/api/admin/ai-copilot' })
    assert.equal(projectResponse.status, 200)
    assert.match(projectResponse.body.answer, /Current project status counts \(not historical\): Active: 2, Completed: 1/)
    assert.doesNotMatch(projectResponse.body.answer, /names? is unavailable/i)
    assert.equal(projectAudits.at(-1).metadata.provider, 'verified_aggregate')
    assert.equal(fetchCalls, 0)

    for (const [message, domain] of [
      ['Who is frequently late for attendance?', 'Attendance'],
      ['Who has not submitted employee reports?', 'Report submissions'],
      ['Are any projects delayed or overdue?', 'Project deadlines and delays'],
      ['Which teams have pending work?', 'Team and department performance'],
    ]) {
      const domainWrites = []
      const domainAudits = []
      const domainRoute = makeRoute(false, domainWrites, domainAudits, message)
      const domainResponse = await domainRoute.POST({ url: 'https://brandnest.test/api/admin/ai-copilot' })
      assert.equal(domainResponse.status, 200, message)
      assert.ok(domainResponse.body.answer.startsWith(`${domain} is unavailable:`), message)
      assert.equal(domainAudits[0].metadata.provider, 'none', message)
    }

    const followupWrites = []
    const followupAudits = []
    const followupRoute = makeRoute(
      false,
      followupWrites,
      followupAudits,
      'Which ones?',
      [{ content: 'Show project status counts.' }],
      '00000000-0000-4000-8000-000000000001',
    )
    const followupResponse = await followupRoute.POST({ url: 'https://brandnest.test/api/admin/ai-copilot' })
    assert.equal(followupResponse.status, 200, JSON.stringify(followupResponse.body))
    assert.match(followupResponse.body.answer, /aggregate API supplies counts and statuses only; it contains no verified employee or project names/i)
    assert.equal(followupAudits[0].metadata.provider, 'none')
    assert.equal(fetchCalls, 0)

    const failedWrites = []
    const failedAudits = []
    const failedRoute = makeRoute(true, failedWrites, failedAudits)
    const failedResponse = await failedRoute.POST({ url: 'https://brandnest.test/api/admin/ai-copilot' })
    assert.equal(failedResponse.status, 503)
    assert.equal(failedResponse.body.error.code, 'history_unavailable')
    assert.equal(failedAudits.at(-1).metadata.stage, 'conversation_metadata_update')

    process.env.GEMINI_API_KEY = 'test-server-key'
    let providerRequest
    global.fetch = async (url, options) => {
      fetchCalls += 1
      providerRequest = { url, options }
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'The verified lead intake aggregate is unavailable in this test.' }] } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    const providerWrites = []
    const providerAudits = []
    const providerRoute = makeRoute(
      false,
      providerWrites,
      providerAudits,
      'How many leads from alex@example.com?',
    )
    const providerResponse = await providerRoute.POST({ url: 'https://brandnest.test/api/admin/ai-copilot' })
    assert.equal(providerResponse.status, 200)
    assert.equal(providerResponse.body.answer, 'The verified lead intake aggregate is unavailable in this test.')
    assert.equal(providerResponse.body.conversationId, '00000000-0000-4000-8000-000000000001')
    assert.deepEqual(providerWrites.map(item => item.role), ['user', 'assistant'])
    assert.equal(providerAudits.at(-1).metadata.outcome, 'success')
    assert.equal(providerAudits.at(-1).metadata.provider, 'gemini')
    assert.match(providerRequest.url, /models\/gemini-3-flash-preview:generateContent$/)
    assert.equal(providerRequest.options.headers['x-goog-api-key'], 'test-server-key')
    const providerBody = JSON.parse(providerRequest.options.body)
    assert.match(providerBody.contents[0].parts[0].text, /Sanitized current question: How many leads from \[redacted email\]\?/)
    assert.doesNotMatch(providerBody.contents[0].parts[0].text, /alex@example\.com/)
    assert.match(providerBody.contents[0].parts[0].text, /Aggregate data:/)
    assert.equal(fetchCalls, 1)

    global.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'There were 999 leads received.' }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    const rejectedWrites = []
    const rejectedRoute = makeRoute(
      false,
      rejectedWrites,
      providerAudits,
      'How many leads did we receive?',
    )
    const rejectedResponse = await rejectedRoute.POST({ url: 'https://brandnest.test/api/admin/ai-copilot' })
    assert.equal(rejectedResponse.status, 200)
    assert.match(rejectedResponse.body.answer, /lead intake submissions is unavailable/i)
    assert.doesNotMatch(rejectedResponse.body.answer, /999/)
    assert.deepEqual(rejectedWrites.map(item => item.role), ['user', 'assistant'])
    assert.equal(rejectedWrites.at(-1).content, rejectedResponse.body.answer)
    assert.equal(providerAudits.at(-1).metadata.outcome, 'success')
    assert.equal(providerAudits.at(-1).metadata.provider, 'verified_fallback')
    assert.equal(providerAudits.at(-1).metadata.verificationFallbackReason, 'unavailable_aggregate')

    global.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'This month, we received 4 orders.' }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    const verifiedSnapshot = {
      range: '30d',
      generatedAt: '2026-12-24T12:00:00.000Z',
      finance: {
        status: 'verified', totalDue: 250, totalPaid: 50, records: 2,
        duePeriod: 'all_time', paidPeriod: '30d', currency: 'unknown',
        malformedDueRows: 0, malformedPaidRows: 0, statusPeriod: 'all_time', statuses: {},
      },
      leadIntake: { status: 'verified', count: 3, contact: 2, wizard: 1, other: 0 },
      crm: { status: 'verified', recordCount: 2, statuses: {}, note: 'Separate CRM records; not linked to lead submissions' },
      projects: { status: 'verified', count: 1, statuses: { Active: 1 }, note: 'Current status counts; due_day is not used for deadlines' },
      orders: { status: 'verified', count: 4, statuses: { New: 4 }, note: 'Order counts only; order prices and statuses are not revenue' },
      unavailable: [],
    }
    const periodWrites = []
    const periodAudits = []
    const periodRoute = makeRoute(
      false,
      periodWrites,
      periodAudits,
      'Give me a verified operational overview',
      [],
      null,
      verifiedSnapshot,
    )
    const periodResponse = await periodRoute.POST({ url: 'https://brandnest.test/api/admin/ai-copilot' })
    assert.equal(periodResponse.status, 200)
    assert.match(periodResponse.body.answer, /Verified operational overview for the last 30 days/)
    assert.doesNotMatch(periodResponse.body.answer, /This month/)
    assert.match(periodResponse.body.answer, /Lead intake submissions: 3/)
    assert.match(periodResponse.body.answer, /Orders: 4/)
    assert.match(periodResponse.body.answer, /amount_due is 250 all-time/)
    assert.match(periodResponse.body.answer, /amount_paid is 50 for the last 30 days/)
    assert.equal(periodAudits.at(-1).metadata.provider, 'verified_fallback')
    assert.equal(periodAudits.at(-1).metadata.verificationFallbackReason, 'wrong_reporting_period')
  } finally {
    global.fetch = previousFetch
    if (previousApiKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = previousApiKey
  }
})

test('unavailable sources stay explicit while unrelated aggregates remain available', async () => {
  const selected = new Map()
  const rows = {
    admin_project_payments: [{ amount_due: '100.00', amount_paid: '50.00', status: 'Partial', paid_date: '2026-01-01' }],
    customer_messages: [{ source: 'contact', created_at: '2026-01-01T00:00:00Z' }],
    crm_clients: [{ status: 'private@example.test', created_at: '2026-01-01T00:00:00Z' }],
    admin_projects: [],
    orders: [{ status: 'New', created_at: '2026-01-01T00:00:00Z' }],
  }
  const database = {
    from(table) {
      return {
        select(columns) { selected.set(table, columns); return this },
        order() { return this },
        range() { return this },
        gte() { return this },
        lte() { return this },
        then(resolve) {
          const result = table === 'admin_projects'
            ? { data: null, error: { code: '42P01', message: 'table not found' } }
            : { data: rows[table] || [], error: null }
          return Promise.resolve(result).then(resolve)
        },
      }
    },
  }
  const analytics = loadTs('lib/ai-copilot/analytics.ts', {
    'server-only': {},
    '@/lib/supabase-admin': { supabaseAdmin: database },
  })
  const data = await analytics.getCopilotData('all')
  assert.equal(data.finance.totalPaid, 50)
  assert.equal(data.leadIntake.count, 1)
  assert.equal(data.crm.recordCount, 1)
  assert.deepEqual(data.crm.statuses, { 'Other / unspecified': 1 })
  assert.equal(data.orders.count, 1)
  assert.equal(data.projects.status, 'unavailable')
  assert.equal(data.projects.count, null)
  assert.match(data.unavailable.find(item => item.domain === 'Admin projects').reason, /not available/)
  assert.deepEqual(selected.get('customer_messages'), 'created_at,source')
})

test('today and this-month bounds are precise while project status stays current-state', async () => {
  const queries = []
  const database = {
    from(table) {
      const queryFilters = []
      queries.push({ table, filters: queryFilters })
      return {
        select() { return this },
        order() { return this },
        range() { return this },
        gte(column, value) { queryFilters.push(['gte', column, value]); return this },
        lte(column, value) { queryFilters.push(['lte', column, value]); return this },
        then(resolve) { return Promise.resolve({ data: [], error: null }).then(resolve) },
      }
    },
  }
  const analytics = loadTs('lib/ai-copilot/analytics.ts', {
    'server-only': {},
    '@/lib/supabase-admin': { supabaseAdmin: database },
  })
  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  await analytics.getCopilotData('today')
  assert.deepEqual(queries.find(query => query.table === 'admin_project_payments' && query.filters.length).filters, [['gte', 'paid_date', today], ['lte', 'paid_date', today]])
  assert.deepEqual(queries.find(query => query.table === 'customer_messages').filters[0], ['gte', 'created_at', `${today}T00:00:00.000Z`])
  assert.deepEqual(queries.find(query => query.table === 'admin_projects').filters, [])

  const firstOfMonth = new Date(now)
  firstOfMonth.setUTCDate(1)
  firstOfMonth.setUTCHours(0, 0, 0, 0)
  await analytics.getCopilotData('thisMonth')
  assert.deepEqual(queries.filter(query => query.table === 'admin_project_payments' && query.filters.length).at(-1).filters, [
    ['gte', 'paid_date', firstOfMonth.toISOString().slice(0, 10)],
    ['lte', 'paid_date', today],
  ])
})

test('amount_due stays all-time while amount_paid uses the selected paid_date window', async () => {
  const queries = []
  const database = {
    from(table) {
      const query = { table, columns: '', filters: [] }
      queries.push(query)
      return {
        select(columns) { query.columns = columns; return this },
        order() { return this },
        range() { return this },
        gte(column, value) { query.filters.push(['gte', column, value]); return this },
        lte(column, value) { query.filters.push(['lte', column, value]); return this },
        then(resolve) {
          const data = table === 'admin_project_payments' && query.columns === 'amount_due'
            ? [{ amount_due: '100.00' }, { amount_due: '40.00' }]
            : table === 'admin_project_payments' && query.columns === 'status'
            ? [{ status: 'Paid' }, { status: 'Pending' }, { status: 'Overdue' }]
            : table === 'admin_project_payments'
            ? [{ amount_paid: '25.00', paid_date: '2026-12-20' }]
              : []
          return Promise.resolve({ data, error: null }).then(resolve)
        },
      }
    },
  }
  const analytics = loadTs('lib/ai-copilot/analytics.ts', {
    'server-only': {},
    '@/lib/supabase-admin': { supabaseAdmin: database },
  })
  const data = await analytics.getCopilotData('7d')
  const dueQuery = queries.find(query => query.table === 'admin_project_payments' && query.columns === 'amount_due')
  const paidQuery = queries.find(query => query.table === 'admin_project_payments' && query.columns === 'amount_paid,paid_date')
  const statusQuery = queries.find(query => query.table === 'admin_project_payments' && query.columns === 'status')
  assert.deepEqual(dueQuery.filters, [])
  assert.deepEqual(paidQuery.filters.map(([kind, column]) => [kind, column]), [['gte', 'paid_date'], ['lte', 'paid_date']])
  assert.deepEqual(statusQuery.filters, [])
  assert.equal(data.finance.totalDue, 140)
  assert.equal(data.finance.totalPaid, 25)
  assert.deepEqual(data.finance.statuses, { Paid: 1, Pending: 1, Overdue: 1 })
  assert.equal(data.finance.statusPeriod, 'all_time')
  assert.equal(data.finance.malformedDueRows, 0)
  assert.equal(data.finance.malformedPaidRows, 0)
  assert.equal(data.finance.duePeriod, 'all_time')
  assert.equal(data.finance.paidPeriod, '7d')
})

test('AI migration enables RLS, revokes direct grants, and guards conversation ownership', () => {
  const migration = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '035_brandnest_ai_copilot.sql'), 'utf8')
  assert.match(migration, /alter table public\.brandnest_ai_conversations enable row level security/i)
  assert.match(migration, /alter table public\.brandnest_ai_messages enable row level security/i)
  assert.match(migration, /alter table public\.brandnest_ai_audit enable row level security/i)
  assert.doesNotMatch(migration, /grant (?:select|insert|update|delete|all).*to (?:anon|authenticated)/i)
  assert.match(migration, /owner_id = auth\.uid\(\)/i)
  assert.match(migration, /brandnest_ai_message_owner_guard/i)
  assert.match(migration, /where id = new\.conversation_id and owner_id = new\.owner_id/i)
})

test('copilot route has fixed tables, server-side key, explicit configuration failure, and metadata-only audit', () => {
  const route = fs.readFileSync(path.join(__dirname, '..', 'app', 'api', 'admin', 'ai-copilot', 'route.ts'), 'utf8')
  const analytics = fs.readFileSync(path.join(__dirname, '..', 'lib', 'ai-copilot', 'analytics.ts'), 'utf8')
  for (const table of ['admin_project_payments', 'customer_messages', 'crm_clients', 'admin_projects', 'orders']) {
    assert.match(analytics, new RegExp(table))
  }
  assert.match(route, /process\.env\.GEMINI_API_KEY/)
  assert.doesNotMatch(route, /NEXT_PUBLIC_GEMINI_API_KEY/)
  assert.match(route, /GEMINI_API_KEY is not configured/)
  assert.doesNotMatch(route, /customer_messages.*select\(['"][^'"]*(name|email|phone|description)/i)
  assert.match(route, /metadata: \{ range, intent: action, outcome,/)
  assert.match(route, /verifyAnswerAgainstSnapshot\(answer, data, range/)
  assert.match(route, /unavailableDomain[\s\S]*?provider = 'none'/)
  assert.match(route, /metadataUpdate\.error/)
  assert.match(route, /GEMINI_GENERATE_CONTENT_URL/)
  assert.match(route, /providerErrorCategory: failure\.category/)
  assert.match(route, /Gemini provider request failed/)
  assert.match(route, /buildProviderPrompt\(question \|\| actionLabels\[action\], action, data, priorTopics, range\)/)
  assert.doesNotMatch(route, /metadata:\s*\{[^}]*prompt/i)
  assert.match(route, /requireAdmin\(request\)/)
  assert.match(route, /requestAllowed\(actor\.id, request, 'ai-copilot'/)
  assert.match(route, /sameOrigin\(request\)/)
  assert.match(route, /\.eq\('conversation_id', conversationId\)[\s\S]*?\.eq\('owner_id', actor\.id\)/)
  assert.doesNotMatch(route, /text:\s*input\.message/)
})
