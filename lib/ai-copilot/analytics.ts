import 'server-only'
import { supabaseAdmin } from '@/lib/supabase-admin'

export type DateRange = 'today' | 'thisMonth' | '7d' | '30d' | '90d' | 'all'
export type Coverage = 'verified' | 'partial' | 'unavailable'

type DataSource = {
  status: Coverage
  truncated: boolean
}

export type CopilotData = {
  range: DateRange
  generatedAt: string
  finance: DataSource & {
    label: 'Recorded project payments'
    currency: 'unknown'
    duePeriod: 'all_time'
    paidPeriod: DateRange
    records: number | null
    totalDue: number | null
    totalPaid: number | null
    malformedDueRows: number | null
    malformedPaidRows: number | null
    statusPeriod: 'all_time'
    statuses: Record<string, number>
  }
  leadIntake: DataSource & { count: number | null; contact: number | null; wizard: number | null; other: number | null }
  crm: DataSource & {
    recordCount: number | null
    statuses: Record<string, number>
    note: 'Separate CRM records; not linked to lead submissions'
  }
  projects: {
    status: 'verified' | 'unavailable'
    count: number | null
    statuses: Record<string, number>
    note: 'Current status counts; due_day is not used for deadlines'
  }
  orders: DataSource & {
    count: number | null
    statuses: Record<string, number>
    note: 'Order counts only; order prices and statuses are not revenue'
  }
  unavailable: Array<{ domain: string; reason: string }>
}

const PAGE_SIZE = 1000
const MAX_ROWS = 10_000

export function parseStrictAmount(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(value)) return null
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}

export function validateDateRange(value: unknown): DateRange {
  if (value === undefined) return '30d'
  if (value === 'today' || value === 'thisMonth' || value === '7d' || value === '30d' || value === '90d' || value === 'all') return value
  throw new Error('INVALID_DATE_RANGE')
}

function statusCounts(rows: Array<Record<string, unknown>>, key: string, allowed: string[]) {
  const counts: Record<string, number> = {}
  for (const row of rows) {
    const rawStatus = typeof row[key] === 'string' ? row[key].trim() : ''
    const status = allowed.includes(rawStatus) ? rawStatus : 'Other / unspecified'
    counts[status] = (counts[status] || 0) + 1
  }
  return counts
}

function rangeBounds(range: DateRange) {
  const start = new Date()
  start.setUTCHours(0, 0, 0, 0)
  if (range === 'thisMonth') start.setUTCDate(1)
  else if (range !== 'today' && range !== 'all') {
    const days = range === '7d' ? 7 : range === '30d' ? 30 : 90
    start.setUTCDate(start.getUTCDate() - (days - 1))
  }
  const now = new Date()
  return {
    start: range === 'all' ? null : start.toISOString(),
    end: now.toISOString(),
    paymentEnd: now.toISOString().slice(0, 10),
  }
}

function isMissingTable(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const record = error as Record<string, unknown>
  return /42P01|PGRST205|does not exist|could not find the table/i.test(`${record.code || ''} ${record.message || ''}`)
}

async function readAllPages(
  queryPage: (from: number, to: number) => Promise<{ data: unknown[] | null; error: unknown }>,
) {
  const rows: Array<Record<string, unknown>> = []
  for (let from = 0; from <= MAX_ROWS; from += PAGE_SIZE) {
    const to = Math.min(from + PAGE_SIZE - 1, MAX_ROWS)
    const result = await queryPage(from, to)
    if (result.error) return { rows: [], error: result.error, truncated: false }
    const page = (result.data || []) as Array<Record<string, unknown>>
    if (from >= MAX_ROWS) return { rows, error: null, truncated: page.length > 0 }
    rows.push(...page)
    if (page.length < PAGE_SIZE) return { rows, error: null, truncated: false }
  }
  return { rows, error: null, truncated: false }
}

function sourceUnavailable(domain: string, error: unknown) {
  return {
    domain,
    reason: isMissingTable(error)
      ? 'The required table is not available in the deployed schema.'
      : 'The data source could not be read; no totals are reported.',
  }
}

export async function getCopilotData(rangeInput: unknown): Promise<CopilotData> {
  const db = supabaseAdmin
  if (!db) throw new Error('SUPABASE_SERVER_UNAVAILABLE')
  const range = validateDateRange(rangeInput)
  const bounds = rangeBounds(range)
  const unavailable: CopilotData['unavailable'] = [
    { domain: 'Attendance', reason: 'No verified attendance ledger is present in the deployed schema.' },
    { domain: 'Employee tasks and performance', reason: 'No verified task or performance ledger is present; employee incident reports are not performance data.' },
    { domain: 'Expenses', reason: 'No verified expense ledger is present in the deployed schema.' },
    { domain: 'Report submissions', reason: 'No verified submission-tracking table is present.' },
    { domain: 'Lead follow-up and conversion', reason: 'Lead submissions have no verified follow-up or conversion state.' },
    { domain: 'Team and department performance', reason: 'No verified team or department performance records or scoped analytics are present.' },
    { domain: 'Project deadlines and delays', reason: 'No verified deadline-tracking data is present; project due_day is not used to determine whether work is late or overdue.' },
    { domain: 'Employee and project names', reason: 'The aggregate API supplies counts and statuses only; it contains no verified employee or project names.' },
  ]

  let finance: CopilotData['finance'] = {
    status: 'unavailable', truncated: false, label: 'Recorded project payments',
    duePeriod: 'all_time', paidPeriod: range,
    currency: 'unknown', records: null, totalDue: null, totalPaid: null,
    malformedDueRows: null, malformedPaidRows: null, statusPeriod: 'all_time', statuses: {},
  }
  const dueRows = await readAllPages(async (from, to) => await db
    .from('admin_project_payments')
    .select('amount_due')
    .order('id', { ascending: true })
    .range(from, to))
  const payments = await readAllPages(async (from, to) => {
    let query = db
      .from('admin_project_payments')
      .select('amount_paid,paid_date')
      .order('paid_date', { ascending: true, nullsFirst: true })
      .order('id', { ascending: true })
      .range(from, to)
    if (bounds.start) query = query.gte('paid_date', bounds.start.slice(0, 10))
    query = query.lte('paid_date', bounds.paymentEnd)
    return await query
  })
  const paymentStatuses = await readAllPages(async (from, to) => await db
    .from('admin_project_payments')
    .select('status')
    .order('id', { ascending: true })
    .range(from, to))
  if (payments.error || dueRows.error || paymentStatuses.error) {
    unavailable.push(sourceUnavailable('Recorded project payments', payments.error || dueRows.error || paymentStatuses.error))
  } else {
    let totalDue = 0
    let totalPaid = 0
    let malformedDue = 0
    let malformedPaid = 0
    for (const row of dueRows.rows) {
      const due = parseStrictAmount(row.amount_due)
      if (due === null) malformedDue += 1
      else totalDue += due
    }
    for (const row of payments.rows) {
      const paid = parseStrictAmount(row.amount_paid)
      if (paid === null) malformedPaid += 1
      else totalPaid += paid
    }
    const truncated = payments.truncated || dueRows.truncated || paymentStatuses.truncated
    finance = {
      status: malformedDue > 0 || malformedPaid > 0 || truncated ? 'partial' : 'verified',
      truncated,
      label: 'Recorded project payments',
      duePeriod: 'all_time',
      paidPeriod: range,
      currency: 'unknown',
      records: payments.rows.length,
      totalDue,
      totalPaid,
      malformedDueRows: malformedDue,
      malformedPaidRows: malformedPaid,
      statusPeriod: 'all_time',
      statuses: statusCounts(paymentStatuses.rows, 'status', ['Pending', 'Paid', 'Partial', 'Overdue']),
    }
  }

  let leadIntake: CopilotData['leadIntake'] = { status: 'unavailable', truncated: false, count: null, contact: null, wizard: null, other: null }
  const leads = await readAllPages(async (from, to) => {
    let query = db
      .from('customer_messages')
      .select('created_at,source')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
    if (bounds) {
      if (bounds.start) query = query.gte('created_at', bounds.start)
      query = query.lte('created_at', bounds.end)
    }
    return await query
  })
  if (leads.error) {
    unavailable.push(sourceUnavailable('Lead intake', leads.error))
  } else {
    leadIntake = {
      status: leads.truncated ? 'partial' : 'verified',
      truncated: leads.truncated,
      count: leads.rows.length,
      contact: leads.rows.filter(row => row.source === 'contact').length,
      wizard: leads.rows.filter(row => row.source === 'wizard').length,
      other: leads.rows.filter(row => row.source !== 'contact' && row.source !== 'wizard').length,
    }
  }

  let crm: CopilotData['crm'] = {
    status: 'unavailable', truncated: false, recordCount: null, statuses: {},
    note: 'Separate CRM records; not linked to lead submissions',
  }
  const crmRows = await readAllPages(async (from, to) => {
    let query = db
      .from('crm_clients')
      .select('status,created_at')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
    if (bounds) {
      if (bounds.start) query = query.gte('created_at', bounds.start)
      query = query.lte('created_at', bounds.end)
    }
    return await query
  })
  if (crmRows.error) {
    unavailable.push(sourceUnavailable('CRM records', crmRows.error))
  } else {
    crm = {
      status: crmRows.truncated ? 'partial' : 'verified',
      truncated: crmRows.truncated,
      recordCount: crmRows.rows.length,
      statuses: statusCounts(crmRows.rows, 'status', ['Assigned', 'In Progress', 'Completed', 'On Hold']),
      note: 'Separate CRM records; not linked to lead submissions',
    }
  }

  let projects: CopilotData['projects'] = {
    status: 'unavailable', count: null, statuses: {},
    note: 'Current status counts; due_day is not used for deadlines',
  }
  const projectRows = await readAllPages(async (from, to) => await db
    .from('admin_projects')
    .select('status')
    .order('id', { ascending: true })
    .range(from, to))
  if (projectRows.error) {
    unavailable.push(sourceUnavailable('Admin projects', projectRows.error))
  } else if (projectRows.truncated) {
    unavailable.push({ domain: 'Admin projects', reason: 'More than 10,000 rows; a complete status count is unavailable.' })
  } else {
    projects = {
      status: 'verified',
      count: projectRows.rows.length,
      statuses: statusCounts(projectRows.rows, 'status', ['Active', 'Completed', 'On Hold', 'Cancelled']),
      note: 'Current status counts; due_day is not used for deadlines',
    }
  }

  let orders: CopilotData['orders'] = {
    status: 'unavailable', truncated: false, count: null, statuses: {},
    note: 'Order counts only; order prices and statuses are not revenue',
  }
  const orderRows = await readAllPages(async (from, to) => {
    let query = db
      .from('orders')
      .select('status,created_at')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
    if (bounds) {
      if (bounds.start) query = query.gte('created_at', bounds.start)
      query = query.lte('created_at', bounds.end)
    }
    return await query
  })
  if (orderRows.error) {
    unavailable.push(sourceUnavailable('Order counts', orderRows.error))
  } else {
    orders = {
      status: orderRows.truncated ? 'partial' : 'verified',
      truncated: orderRows.truncated,
      count: orderRows.rows.length,
      statuses: statusCounts(orderRows.rows, 'status', ['New', 'In Progress', 'Completed']),
      note: 'Order counts only; order prices and statuses are not revenue',
    }
  }

  return { range, generatedAt: new Date().toISOString(), finance, leadIntake, crm, projects, orders, unavailable }
}
