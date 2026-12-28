import type { DateRange } from './analytics'

export type AiAction = 'overview' | 'finance' | 'leads' | 'projects' | 'briefing'

export function validateConversationId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ? value : null
}

export function normalizeQuestion(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 500) return null
  const normalized = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return normalized.length > 0 ? normalized : null
}

export function classifyAction(value: unknown): AiAction | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  if (normalized === 'overview' || normalized === 'finance' || normalized === 'leads' || normalized === 'projects' || normalized === 'briefing') return normalized
  return null
}

export function inferAction(message: string): AiAction {
  const text = message.toLowerCase()
  if (/attendance|employee|staff|performance|task(?:s)?|expense|report submission|incident report|follow.?up|conversion|department|team scope/.test(text)) return 'overview'
  if (/\b(payment|payments|finance|amount due|amount paid|revenue|income|collected|due)\b/.test(text)) return 'finance'
  if (/lead|customer message|intake|crm|client/.test(text)) return 'leads'
  if (/project|due_day|status/.test(text)) return 'projects'
  if (/brief|today|daily|summary/.test(text)) return 'briefing'
  return 'overview'
}

export function inferTimeframe(message: string): DateRange | null {
  const text = message.toLowerCase()
  if (/\btoday\b/.test(text)) return 'today'
  if (/\b(this month|month to date|monthly)\b/.test(text)) return 'thisMonth'
  if (/\b(last|past|previous)\s+7\s+(?:calendar\s+)?days?\b|\b(last|past|previous)\s+week\b|\bweekly\b/.test(text)) return '7d'
  if (/\b(last|past|previous)\s+30\s+(?:calendar\s+)?days?\b/.test(text)) return '30d'
  if (/\b(last|past|previous)\s+90\s+(?:calendar\s+)?days?\b/.test(text)) return '90d'
  if (/\ball[- ]time\b|\bever\b/.test(text)) return 'all'
  return null
}

export function unavailableQuestionDomain(message: string, priorTopics: AiAction[] = []): string | null {
  const text = message.toLowerCase()
  if (/\bprojects?\b.{0,80}\b(?:delay(?:ed|s)?|overdue|deadline|due date|behind schedule|late)\b|\b(?:delay(?:ed|s)?|overdue|deadline|due date|behind schedule)\b.{0,80}\bprojects?\b/.test(text)) return 'Project deadlines and delays'
  if (/\b(?:attendance|absent|absence|present at work|clock(?:ed)? in|clock(?:ed)? out|tard(?:y|iness))\b/.test(text)
    || (/\b(?:late|irregular)\b/.test(text) && !/\bpayments?\b/.test(text))) return 'Attendance'
  if (/\b(?:expenses?|spend(?:ing)?|expenditure|costs?)\b/.test(text)) return 'Expenses'
  if (/\b(?:report submissions?|submission tracking)\b|\b(?:employee|staff|team member)s?\b.{0,80}\b(?:reports?|submissions?)\b.{0,80}\b(?:submi(?:t(?:ted|ting)?|ssions?)|turn(?:ed)?\s+in|track|status|history)\b|\b(?:who|which)\b.{0,80}\b(?:has|have|had|hasn't|haven't|has not|have not)\b.{0,40}\b(?:submi(?:t(?:ted|ting)?|ssions?)|turn(?:ed)?\s+in)\b.{0,40}\b(?:employee|staff|team member)?\s*reports?\b/.test(text)) return 'Report submissions'
  if (/\b(?:lead|leads)\b.{0,80}\b(?:follow[ -]?up|conver(?:sion|t(?:ed|ing)?))\b|\b(?:follow[ -]?up|conver(?:sion|t(?:ed|ing)?))\b.{0,80}\b(?:lead|leads)\b/.test(text)) return 'Lead follow-up and conversion'
  if (/\bteams?\b.{0,80}\b(?:pending|unfinished|incomplete|open)\b.{0,40}\b(?:work|tasks?|items?)\b|\b(?:pending|unfinished|incomplete|open)\b.{0,40}\b(?:work|tasks?|items?)\b.{0,80}\bteams?\b/.test(text)) return 'Team and department performance'
  if (/\b(?:team|department)\b.{0,60}\bperformance\b|\bperformance\b.{0,60}\b(?:team|department)\b/.test(text)) return 'Team and department performance'
  if (/\b(?:employee|staff|team member)s?\b.{0,80}\b(?:tasks?|performance|performers?)\b|\b(?:tasks?|performance|performers?)\b.{0,80}\b(?:employee|staff|team member)s?\b|\bwho\b.{0,80}\b(?:tasks?|performance|performers?)\b/.test(text)) return 'Employee tasks and performance'
  if (/\b(?:employee|staff|team member)s?\b.{0,60}\bname\b|\bname(?:s)?\s+of\s+(?:the\s+)?(?:employees?|staff|team members?)\b|\b(?:who|which)\b.{0,80}\b(?:employees?|staff|team members?)\b|\b(?:list|show)\b.{0,30}\b(?:employees?|staff|team members?)\b/.test(text)) return 'Employee and project names'
  if (/\bproject(?:s)?\b.{0,60}\bname\b|\bname(?:s)?\s+of\s+(?:the\s+)?projects?\b|\b(?:who|which|what)\b.{0,80}\bprojects?\b|\b(?:list|show)(?:\s+me)?(?:\s+(?:all|the|current|my|our|active|completed|available)){0,3}\s+projects?\b(?!\s+(?:status|count|counts)\b)/.test(text)) return 'Employee and project names'
  if (priorTopics.at(-1) === 'projects' && message.length <= 60 && /^(?:and\s+)?(?:which|what)\s+(?:ones?|ones?\s+are\s+those|are\s+they|are\s+those)(?:\s+.+)?[?.!]*$/i.test(message.trim())) return 'Employee and project names'
  return null
}

function normalizedNumber(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, '')
}

function numericFacts(value: unknown, facts = new Set<string>()): Set<string> {
  if (typeof value === 'number' && Number.isFinite(value)) {
    facts.add(normalizedNumber(value))
  } else if (Array.isArray(value)) {
    for (const item of value) numericFacts(item, facts)
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) numericFacts(item, facts)
  }
  return facts
}

function spelledNumberValue(phrase: string): number | null {
  const values: Record<string, number> = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
    sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  }
  let total = 0
  let group = 0
  for (const word of phrase.toLowerCase().split(/[\s-]+/).filter(item => item !== 'and')) {
    if (word === 'hundred') group = (group || 1) * 100
    else if (word === 'thousand' || word === 'million' || word === 'billion') {
      const scale = word === 'thousand' ? 1_000 : word === 'million' ? 1_000_000 : 1_000_000_000
      total += (group || 1) * scale
      group = 0
    } else if (Object.prototype.hasOwnProperty.call(values, word)) {
      group += values[word]
    } else {
      return null
    }
  }
  return total + group
}

function parseFormattedNumber(token: string): number {
  const suffix = token.match(/[kmb]$/i)?.[0].toLowerCase()
  const multiplier = suffix === 'k' ? 1_000 : suffix === 'm' ? 1_000_000 : suffix === 'b' ? 1_000_000_000 : 1
  const raw = token.replace(/[$€£₹\s\u00a0\u202f]/g, '').replace(/[kmb]$/i, '')
  if (/[eE]/.test(raw)) return Number(raw) * multiplier

  const lastSeparator = Math.max(raw.lastIndexOf(','), raw.lastIndexOf('.'))
  if (lastSeparator >= 0 && raw.length - lastSeparator - 1 <= 2) {
    const whole = raw.slice(0, lastSeparator).replace(/[,.]/g, '')
    const fraction = raw.slice(lastSeparator + 1)
    return Number(`${whole}.${fraction}`) * multiplier
  }
  return Number(raw.replace(/[,.]/g, '')) * multiplier
}

function extractNumericClaims(text: string): { values: number[]; hasOrdinal: boolean } {
  const values: number[] = []
  let hasOrdinal = false
  const tokens = text.match(/(?<![\w.])(?:[$€£₹]\s*)?-?(?:\d{1,3}(?:[,. \u00a0\u202f]\d{2,3})+|\d+)(?:[,.]\d+)?(?:e[+-]?\d+)?[kmb]?(?:st|nd|rd|th)?(?![\w.])/gi) || []
  for (const token of tokens) {
    if (/(?:st|nd|rd|th)$/i.test(token)) {
      hasOrdinal = true
      continue
    }
    values.push(parseFormattedNumber(token))
  }

  const numberWords = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\s-]+(?:and[\s-]+)?(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion))*\b/gi
  for (const match of text.matchAll(numberWords)) {
    const value = spelledNumberValue(match[0])
    if (value !== null) values.push(value)
  }
  return { values, hasOrdinal }
}

function splitAnswerClauses(text: string): string[] {
  return text
    .split(/[;!?\n]+|\.(?!\d)/)
    .flatMap(clause => clause.split(/\s+\b(?:and|whereas|while)\b\s+/i))
    .flatMap(clause => clause.split(/,\s*(?=(?:amount[_ ](?:due|paid)|total[_ ](?:due|paid)|due[_ ]total)\b)/i))
}

function paymentMetricMismatch(text: string, snapshot: unknown): boolean {
  if (!isRecord(snapshot) || !isRecord(snapshot.finance)) return false
  const clauses = splitAnswerClauses(text)
  const labeledMetrics: Array<[RegExp, unknown]> = [
    [/\b(?:amount[_ ]due|total[_ ]due|due[_ ]total)\b/i, snapshot.finance.totalDue],
    [/\b(?:amount[_ ]paid|total[_ ]paid)\b/i, snapshot.finance.totalPaid],
  ]
  for (const clause of clauses) {
    for (const [label, expected] of labeledMetrics) {
      if (!label.test(clause)) continue
      const claims = extractNumericClaims(clause)
      if (claims.hasOrdinal) return true
      if (claims.values.length && typeof expected !== 'number') return true
      if (typeof expected === 'number' && claims.values.some(value => normalizedNumber(value) !== normalizedNumber(expected))) return true
    }
  }
  return false
}

export type AnswerVerificationReason =
  | 'unsupported_date'
  | 'unsupported_entity_name'
  | 'invalid_due_period'
  | 'unsupported_currency'
  | 'unsupported_order_revenue'
  | 'unsupported_metric_value'
  | 'unavailable_aggregate'
  | 'partial_aggregate_not_disclosed'
  | 'unsupported_number'
  | 'wrong_reporting_period'
  | 'unsupported_reporting_period'

export type AnswerVerificationResult =
  | { valid: true; reason: null }
  | { valid: false; reason: AnswerVerificationReason }

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function numericScope(snapshot: unknown, question: string): unknown {
  if (!isRecord(snapshot)) return snapshot
  const text = question.toLowerCase()
  if (/\border(?:s)?\b/.test(text)) {
    const orders = isRecord(snapshot.orders) ? snapshot.orders : null
    const asksForCount = /\b(?:how many|number of|count|received)\b/.test(text)
    return { orders: asksForCount ? { count: orders?.count } : snapshot.orders }
  }
  if (/\b(?:lead|leads)\b/.test(text) && /\b(?:receiv(?:e|ed)|intake|submission)s?\b/.test(text)) {
    const leadIntake = isRecord(snapshot.leadIntake) ? snapshot.leadIntake : null
    return { leadIntake: { count: leadIntake?.count } }
  }
  if (/\b(?:crm|clients?)\b/.test(text)) return { crm: snapshot.crm }
  if (/\b(?:lead|leads)\b/.test(text)) return { leadIntake: snapshot.leadIntake, crm: snapshot.crm }
  if (/\b(?:payment|payments|amount[_ ]due|amount[_ ]paid|finance|revenue|income|collected)\b/.test(text)) {
    return { finance: snapshot.finance }
  }
  if (/\bprojects?\b/.test(text)) return { projects: snapshot.projects }
  return snapshot
}

function monthNumber(value: string): number | null {
  const months = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december',
  ]
  const normalized = value.toLowerCase().replace(/\.$/, '')
  const fullName = months.findIndex(month => month === normalized)
  if (fullName >= 0) return fullName + 1
  const shortName = months.findIndex(month => month.slice(0, 3) === normalized)
  return shortName >= 0 ? shortName + 1 : null
}

function reportingMonths(snapshot: unknown, range: DateRange): Set<string> {
  if (!isRecord(snapshot) || typeof snapshot.generatedAt !== 'string' || range === 'all') return new Set()
  const end = new Date(snapshot.generatedAt)
  if (!Number.isFinite(end.getTime())) return new Set()
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()))
  if (range === 'thisMonth') start.setUTCDate(1)
  else if (range !== 'today') start.setUTCDate(start.getUTCDate() - (Number(range.slice(0, -1)) - 1))

  const months = new Set<string>()
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1))
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1))
  while (cursor <= last) {
    months.add(`${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`)
    cursor.setUTCMonth(cursor.getUTCMonth() + 1)
  }
  return months
}

function containsUnsupportedEntityName(answer: string): boolean {
  const categoryLabels = new Set([
    'activity', 'assignments', 'count', 'counts', 'data', 'deadlines', 'delays',
    'details', 'information', 'leads', 'metrics', 'names', 'orders', 'overview',
    'payments', 'performance', 'progress', 'records', 'report', 'reports',
    'status', 'statuses', 'summary', 'tasks', 'updates',
  ])
  const entityLabels = /\b(?:Project|Employee|Staff member|Team member)\s+(?:named\s+)?([A-Z][a-z]+)\b/g
  for (const match of answer.matchAll(entityLabels)) {
    if (!categoryLabels.has(match[1].toLowerCase())) return true
  }
  return /\b(?:assigned to|managed by|owned by|worked with|handled by)\s+[A-Z][a-z]+\s+[A-Z][a-z]+\b/.test(answer)
}

export function verifyAnswerAgainstSnapshot(
  answer: string,
  snapshot: unknown,
  range: DateRange,
  question = '',
): AnswerVerificationResult {
  const facts = numericFacts(numericScope(snapshot, question))
  const questionText = question.toLowerCase()
  const answerText = answer.toLowerCase()
  if (isRecord(snapshot)) {
    const sources: Array<[string, RegExp, unknown]> = [
      ['orders', /\border(?:s)?\b/, snapshot.orders],
      ['lead intake', /\b(?:lead|leads|submissions?)\b/, snapshot.leadIntake],
      ['CRM', /\b(?:crm|clients?)\b/, snapshot.crm],
      ['payments', /\b(?:payment|payments|amount[_ ]due|amount[_ ]paid|collected|revenue|income)\b/, snapshot.finance],
      ['projects', /\bprojects?\b/, snapshot.projects],
    ]
    const unavailableDisclosure = /\b(?:unavailable|not available|not verified|no verified|could not be read|not recorded|missing|unknown|unable to verify)\b/
    const partialDisclosure = /\b(?:partial|incomplete|capped|limited|at least|may not include all)\b/
    for (const [, pattern, source] of sources) {
      const isRelevant = pattern.test(questionText) || pattern.test(answerText)
      if (!isRelevant) continue
      if (!isRecord(source) || (source.status !== 'verified' && source.status !== 'partial')) {
        if (unavailableDisclosure.test(answerText)) continue
        return { valid: false, reason: 'unavailable_aggregate' }
      }
      if (source.status === 'partial' && !partialDisclosure.test(answerText)) {
        return { valid: false, reason: 'partial_aggregate_not_disclosed' }
      }
    }
  }

  const dates = new Set<string>()
  const serialized = JSON.stringify(snapshot)
  for (const match of serialized.matchAll(/\b\d{4}-\d{2}-\d{2}(?=T|\b)/g)) dates.add(match[0])

  const dateClaims = [...answer.matchAll(/\b\d{4}-\d{2}-\d{2}(?=T|\b)/g)].map(match => match[0])
  if (dateClaims.some(date => !dates.has(date))) return { valid: false, reason: 'unsupported_date' }
  if (containsUnsupportedEntityName(answer)) {
    return { valid: false, reason: 'unsupported_entity_name' }
  }
  const duePeriodClaims = splitAnswerClauses(answer).some(clause =>
    /\b(?:amount[_ ]due|total[_ ]due|due[_ ]total)\b[^.!?\n]*(?:selected\s+(?:reporting\s+)?(?:window|period|range)|reporting\s+(?:window|period|range)|this month|today|last|past|previous|during|within)\b/i.test(clause))
  if (duePeriodClaims) {
    return { valid: false, reason: 'invalid_due_period' }
  }

  const monthYearPattern = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(19\d{2}|20\d{2})\b/gi
  let unsupportedMonthYear = false
  const expectedMonths = reportingMonths(snapshot, range)
  const withoutDateContext = answer
    .replace(/\b\d{4}-\d{2}-\d{2}(?=T|\b)/g, ' ')
    .replace(monthYearPattern, (claim, month: string, year: string) => {
      const monthIndex = monthNumber(month)
      const key = monthIndex ? `${year}-${String(monthIndex).padStart(2, '0')}` : ''
      if (!expectedMonths.has(key)) unsupportedMonthYear = true
      return month
    })
  if (unsupportedMonthYear) return { valid: false, reason: 'unsupported_date' }

  const rangePhrases: Partial<Record<DateRange, RegExp>> = {
    '7d': /\b(?:last|past|previous)\s+7\s+(?:calendar\s+)?days?\b|\b7[- ]day\b/gi,
    '30d': /\b(?:last|past|previous)\s+30\s+(?:calendar\s+)?days?\b|\b30[- ]day\b/gi,
    '90d': /\b(?:last|past|previous)\s+90\s+(?:calendar\s+)?days?\b|\b90[- ]day\b/gi,
  }
  const paymentText = rangePhrases[range]
    ? withoutDateContext.replace(rangePhrases[range]!, ' ')
    : withoutDateContext
  const numericText = paymentText.replace(/[.!?]+(?=\s|$)/g, ' ')
  if (/[€£$₹]\s*\d|\d\s*%|\b(?:USD|CAD|EUR|GBP|INR|dollars?|euros?|pounds?|rupees?)\b|\d\s*(?:hundred|thousand|million|billion)\b/iu.test(numericText)) {
    return { valid: false, reason: 'unsupported_currency' }
  }

  if (/\borders?\b.{0,80}\b(?:revenue|sales|income)\b|\b(?:revenue|sales|income)\b.{0,80}\b(?:orders?|order prices?)\b/i.test(answer)
    && !/\borders?\b.{0,60}\b(?:not|never)\b.{0,40}\b(?:revenue|sales|income)\b/i.test(answer)) {
    return { valid: false, reason: 'unsupported_order_revenue' }
  }

  if (paymentMetricMismatch(paymentText, snapshot)) return { valid: false, reason: 'unsupported_metric_value' }
  const numericClaims = extractNumericClaims(numericText)
  if (numericClaims.hasOrdinal || numericClaims.values.some(value => !Number.isFinite(value) || !facts.has(normalizedNumber(value)))) {
    return { valid: false, reason: 'unsupported_number' }
  }

  const timeframeClaims: Array<[RegExp, DateRange]> = [
    [/\btoday\b/gi, 'today'],
    [/\b(?:this month|month to date|monthly)\b/gi, 'thisMonth'],
    [/\b(?:last|past|previous)\s+(?:7\s+(?:calendar\s+)?days?|week)\b|\bweekly\b/gi, '7d'],
    [/\b(?:last|past|previous)\s+30\s+(?:calendar\s+)?days?\b/gi, '30d'],
    [/\b(?:last|past|previous)\s+90\s+(?:calendar\s+)?days?\b/gi, '90d'],
    [/\ball[- ]time\b|\bever\b/gi, 'all'],
  ]
  const timeframeText = answer
    .replace(/\bas of today\b/gi, ' ')
    .replace(
    /\ball[- ]time\b[^;.!?\n]{0,80}\b(?:amount[_ ]due|total[_ ]due|due[_ ]total)\b|\b(?:amount[_ ]due|total[_ ]due|due[_ ]total)\b[^;.!?\n]{0,80}\ball[- ]time\b/gi,
    ' ',
    )
  const claimedRanges = timeframeClaims.flatMap(([pattern, claimedRange]) => [...timeframeText.matchAll(pattern)].map(() => claimedRange))
  if (claimedRanges.some(claimedRange => claimedRange !== range)) return { valid: false, reason: 'wrong_reporting_period' }
  if (!claimedRanges.length && /\b(?:this month|month to date|monthly|last|past|previous|this week|this quarter|this year|yesterday|between)\b/i.test(timeframeText)) {
    return { valid: false, reason: 'unsupported_reporting_period' }
  }
  return { valid: true, reason: null }
}

export function answerMatchesSnapshot(answer: string, snapshot: unknown, range: DateRange, question = ''): boolean {
  return verifyAnswerAgainstSnapshot(answer, snapshot, range, question).valid
}

export function sanitizeQuestionForProvider(question: string): string {
  return question
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted email]')
    .replace(/(?<!\w)\+?(?:\d[\s().-]*){6,14}\d(?!\w)/g, value =>
      /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '[redacted phone]')
}

export function fixedActionPrompt(action: AiAction): string {
  const prompts: Record<AiAction, string> = {
    overview: 'Give a concise operational overview using only the provided verified aggregates. Clearly label unavailable domains, including attendance and employee task/performance data, as unavailable when asked.',
    finance: 'Explain only the recorded project payment aggregates. The amount_due total is all-time because it has no due timestamp; never describe it as belonging to the selected date range. The amount_paid total is filtered by paid_date to the selected reporting window. Payment status counts are all-time across all payment records, including pending and undated records; label them all-time and never imply they are filtered by paid_date. Malformed amount_due counts are all-time; malformed amount_paid counts use the selected paid_date window. Never call these revenue or infer a currency. Disclose malformed or partial data.',
    leads: 'Separate lead intake submissions from CRM client records. Do not claim conversion, follow-up, or deduplicated status.',
    projects: 'Summarize project status counts only. Do not use due_day or infer deadlines or delays.',
    briefing: 'Create a brief summary for the stated reporting window using only the provided aggregates and coverage data. Do not imply that ranged records occurred today unless the window is today or that current project statuses are historical trends.',
  }
  return prompts[action]
}

function reportingWindowInstruction(range: DateRange): string {
  const descriptions: Record<DateRange, string> = {
    today: 'today (UTC)',
    thisMonth: 'this month to date (UTC)',
    '7d': 'the last 7 calendar days, including today (UTC)',
    '30d': 'the last 30 calendar days, including today (UTC)',
    '90d': 'the last 90 calendar days, including today (UTC)',
    all: 'all available records, with no date restriction',
  }
  return `Selected reporting window: ${descriptions[range]}. Do not describe this as a different period (for example, do not say "this month" for a rolling-days window). Any period statement must match this exact selected window.`
}

export function buildProviderPrompt(
  question: string,
  action: AiAction,
  data: unknown,
  priorTopics: AiAction[] = [],
  range: DateRange = '30d',
): string {
  const topicLabels: Record<AiAction, string> = {
    overview: 'Operational overview',
    finance: 'Recorded project payments',
    leads: 'Lead intake and CRM records',
    projects: 'Project status counts',
    briefing: 'Daily operational briefing',
  }
  return [
    `Sanitized current question: ${sanitizeQuestionForProvider(question)}`,
    reportingWindowInstruction(range),
    `Fixed action: ${fixedActionPrompt(action)}`,
    ...(priorTopics.length ? [`Prior topics (fixed categories only): ${priorTopics.map(topic => topicLabels[topic]).join(', ')}`] : []),
    `Aggregate data:\n${JSON.stringify(data)}`,
  ].join('\n')
}
