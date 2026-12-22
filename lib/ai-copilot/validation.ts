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
  if (/\bproject(?:s)?\b.{0,60}\bname\b|\bname(?:s)?\s+of\s+(?:the\s+)?projects?\b|\b(?:who|which|what)\b.{0,80}\bprojects?\b|\b(?:list|show)\b.{0,30}\bprojects?\b/.test(text)) return 'Employee and project names'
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

export function answerMatchesSnapshot(answer: string, snapshot: unknown, range: DateRange): boolean {
  const facts = numericFacts(snapshot)
  if (range === '7d' || range === '30d' || range === '90d') {
    facts.add(range.slice(0, -1))
  }
  const dates = new Set<string>()
  const serialized = JSON.stringify(snapshot)
  for (const match of serialized.matchAll(/\b\d{4}-\d{2}-\d{2}(?=T|\b)/g)) dates.add(match[0])

  const dateClaims = [...answer.matchAll(/\b\d{4}-\d{2}-\d{2}(?=T|\b)/g)].map(match => match[0])
  if (dateClaims.some(date => !dates.has(date))) return false
  if (/\b(?:[Pp]roject|[Ee]mployee|[Ss]taff member|[Tt]eam member)\s+(?:named\s+)?[A-Z][a-z]+|\b(?:assigned to|managed by|owned by|worked with|handled by)\s+[A-Z][a-z]+\s+[A-Z][a-z]+\b/.test(answer)) return false
  if (/\b(?:amount due|total due|due total)\b[^.!?\n]*(?:selected\s+(?:reporting\s+)?(?:window|period|range)|reporting\s+(?:window|period|range)|this month|today|last|past|previous|during|within)\b/i.test(answer)) return false
  const withoutDates = answer.replace(/\b\d{4}-\d{2}-\d{2}(?=T|\b)/g, ' ')
  if (/[€£$₹]\s*\d|\d\s*%|\b(?:USD|CAD|EUR|GBP|INR|dollars?|euros?|pounds?|rupees?)\b|\d\s*(?:hundred|thousand|million|billion)\b/iu.test(withoutDates)) return false
  const numbers = withoutDates.match(/(?<![\w.])(?:[$€£₹]\s*)?-?(?:\d{1,3}(?:[,\s\u00a0\u202f]\d{3})+|\d+)(?:\.\d+)?(?:e[+-]?\d+)?[kmb]?(?:st|nd|rd|th)?(?![\w.])/gi) || []
  for (const token of numbers) {
    if (/(?:st|nd|rd|th)$/i.test(token)) return false
    const suffix = token.match(/[kmb]$/i)?.[0].toLowerCase()
    const multiplier = suffix === 'k' ? 1_000 : suffix === 'm' ? 1_000_000 : suffix === 'b' ? 1_000_000_000 : 1
    const numericValue = Number(token.replace(/[$€£₹,\s\u00a0\u202f]/g, '').replace(/[kmb]$/i, '')) * multiplier
    if (!Number.isFinite(numericValue) || !facts.has(normalizedNumber(numericValue))) return false
  }
  const numberWords = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\s-]+(?:and[\s-]+)?(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion))*\b/gi
  for (const match of withoutDates.matchAll(numberWords)) {
    const value = spelledNumberValue(match[0])
    if (value === null || !facts.has(normalizedNumber(value))) return false
  }

  const timeframeClaims: Array<[RegExp, DateRange]> = [
    [/\btoday\b/gi, 'today'],
    [/\b(?:this month|month to date|monthly)\b/gi, 'thisMonth'],
    [/\b(?:last|past|previous)\s+(?:7\s+(?:calendar\s+)?days?|week)\b|\bweekly\b/gi, '7d'],
    [/\b(?:last|past|previous)\s+30\s+(?:calendar\s+)?days?\b/gi, '30d'],
    [/\b(?:last|past|previous)\s+90\s+(?:calendar\s+)?days?\b/gi, '90d'],
    [/\ball[- ]time\b|\bever\b/gi, 'all'],
  ]
  const timeframeText = answer.replace(/\b(?:all[- ]time\s+(?:amount due|total due|due total)|(?:amount due|total due|due total)\s+(?:is\s+)?all[- ]time)\b/gi, ' ')
  const claimedRanges = timeframeClaims.flatMap(([pattern, claimedRange]) => [...timeframeText.matchAll(pattern)].map(() => claimedRange))
  if (claimedRanges.some(claimedRange => claimedRange !== range)) return false
  if (!claimedRanges.length && /\b(?:this month|month to date|monthly|last|past|previous|this week|this quarter|this year|yesterday|between)\b/i.test(timeframeText)) return false
  return true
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

export function buildProviderPrompt(question: string, action: AiAction, data: unknown, priorTopics: AiAction[] = []): string {
  const topicLabels: Record<AiAction, string> = {
    overview: 'Operational overview',
    finance: 'Recorded project payments',
    leads: 'Lead intake and CRM records',
    projects: 'Project status counts',
    briefing: 'Daily operational briefing',
  }
  return [
    `Sanitized current question: ${sanitizeQuestionForProvider(question)}`,
    `Fixed action: ${fixedActionPrompt(action)}`,
    ...(priorTopics.length ? [`Prior topics (fixed categories only): ${priorTopics.map(topic => topicLabels[topic]).join(', ')}`] : []),
    `Aggregate data:\n${JSON.stringify(data)}`,
  ].join('\n')
}
