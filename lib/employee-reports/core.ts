export const REPORT_CATEGORIES = [
  'Abuse',
  'Disturbing Behaviour',
  'Unprofessional Behaviour',
] as const

export const REPORT_STATUSES = [
  'Pending',
  'Under Review',
  'Resolved',
  'Rejected',
] as const

export const NON_REPORTABLE_EMPLOYEE_IDS = new Set([
  'BN-CEO-001',
  'BN-CCO-002',
  'BN-CMO-003',
  'BN-CAO-004',
  'BN-CFO-005',
])

export class InputError extends Error {}

export type ReportSubmission = {
  targetEmployeeId: string
  categories: (typeof REPORT_CATEGORIES)[number][]
  reason: string
  description: string
  incidentDate: string
  idempotencyKey: string
}

export type DirectoryTarget = {
  employee_id: string
  display_name: string
  position: string
  department: string
  display_order: number
  reportable: boolean
}

export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const employeeIdPattern = /^BN-[A-Z]{2,3}-\d{3}$/
const controls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

export const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

function boundedText(value: unknown, min: number, max: number, allowNewlines = false): value is string {
  if (typeof value !== 'string') return false
  const text = value.trim()
  return text.length >= min && text.length <= max &&
    !(allowNewlines ? controls : /[\u0000-\u001f\u007f]/).test(text)
}

function isIncidentDate(value: unknown, now: Date): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  const latestCivilDate = new Date(now.getTime() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10)
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value <= latestCivilDate
}

export function validateSubmission(value: unknown, now = new Date()): ReportSubmission {
  const allowedFields = new Set([
    'targetEmployeeId',
    'categories',
    'reason',
    'description',
    'incidentDate',
    'idempotencyKey',
  ])
  if (!isObject(value) || Object.keys(value).some(key => !allowedFields.has(key)) ||
    Object.keys(value).length !== allowedFields.size ||
    typeof value.targetEmployeeId !== 'string' || !employeeIdPattern.test(value.targetEmployeeId) ||
    NON_REPORTABLE_EMPLOYEE_IDS.has(value.targetEmployeeId) ||
    !Array.isArray(value.categories) || value.categories.length < 1 ||
    value.categories.length > REPORT_CATEGORIES.length ||
    value.categories.some(category => typeof category !== 'string' ||
      !(REPORT_CATEGORIES as readonly string[]).includes(category)) ||
    new Set(value.categories).size !== value.categories.length ||
    !boundedText(value.reason, 1, 200) ||
    !boundedText(value.description, 10, 5000, true) ||
    !isIncidentDate(value.incidentDate, now) ||
    typeof value.idempotencyKey !== 'string' || !uuidPattern.test(value.idempotencyKey)) {
    throw new InputError('Please check the report details and try again.')
  }

  return {
    targetEmployeeId: value.targetEmployeeId,
    categories: value.categories as ReportSubmission['categories'],
    reason: value.reason.trim(),
    description: value.description.trim(),
    incidentDate: value.incidentDate,
    idempotencyKey: value.idempotencyKey,
  }
}

export function localDateInputValue(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function eligibleTargets(rows: unknown): Omit<DirectoryTarget, 'reportable'>[] {
  if (!Array.isArray(rows)) return []
  return rows
    .filter((row): row is DirectoryTarget =>
      isObject(row) &&
      typeof row.employee_id === 'string' &&
      typeof row.display_name === 'string' &&
      typeof row.position === 'string' &&
      typeof row.department === 'string' &&
      typeof row.display_order === 'number' &&
      row.reportable === true &&
      !NON_REPORTABLE_EMPLOYEE_IDS.has(row.employee_id))
    .sort((a, b) => a.display_order - b.display_order)
    .map(({ employee_id, display_name, position, department, display_order }) => ({
      employee_id,
      display_name,
      position,
      department,
      display_order,
    }))
}

export function parseAdminFilters(params: URLSearchParams) {
  const pageValue = params.get('page') ?? '1'
  const pageSizeValue = params.get('pageSize') ?? '25'
  if (!/^[1-9]\d{0,5}$/.test(pageValue) || !/^(?:[1-9]\d?|100)$/.test(pageSizeValue)) {
    throw new InputError('Invalid pagination.')
  }
  const page = Number(pageValue)
  const pageSize = Number(pageSizeValue)
  if (page > 10000) throw new InputError('Invalid pagination.')
  const employeeId = params.get('employee')
  const category = params.get('category')
  const status = params.get('status')
  if ((employeeId && (!employeeIdPattern.test(employeeId) || NON_REPORTABLE_EMPLOYEE_IDS.has(employeeId))) ||
    (category && !(REPORT_CATEGORIES as readonly string[]).includes(category)) ||
    (status && !(REPORT_STATUSES as readonly string[]).includes(status))) {
    throw new InputError('Invalid report filter.')
  }
  return { page, pageSize, employeeId, category, status }
}

export function validateStatus(value: unknown): (typeof REPORT_STATUSES)[number] {
  if (!isObject(value) || Object.keys(value).length !== 1 ||
    typeof value.status !== 'string' ||
    !(REPORT_STATUSES as readonly string[]).includes(value.status)) {
    throw new InputError('Invalid report status.')
  }
  return value.status as (typeof REPORT_STATUSES)[number]
}
