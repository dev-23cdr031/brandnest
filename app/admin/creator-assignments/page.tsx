'use client'

import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode, Dispatch, SetStateAction } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Banknote,
  Briefcase,
  Camera,
  Check,
  CircleDollarSign,
  ClipboardList,
  Handshake,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UsersRound,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { isAdminEmail, INFLUENCER_EMAILS, VIDEO_EDITOR_EMAILS } from '@/lib/roles'
import { supabase } from '@/lib/supabase'

type CreatorTable =
  | 'video_editor_projects'
  | 'video_editor_clients'
  | 'video_editor_earnings'
  | 'instagram_influencer_campaigns'
  | 'instagram_influencer_collaborations'
  | 'instagram_influencer_earnings'

type FieldType = 'text' | 'textarea' | 'date' | 'select' | 'checkbox' | 'staff'
type FormValues = Record<string, string | boolean>
type CreatorRow = Record<string, unknown> & { id: string; created_at: string }

type FieldDefinition = {
  key: string
  label: string
  type: FieldType
  required?: boolean
  options?: readonly string[]
  placeholder?: string
}

type TableDefinition = {
  label: string
  group: 'Video editor' | 'Influencer'
  description: string
  staffLabel: string
  staffRole: 'editor' | 'influencer'
  noun: string
  icon: LucideIcon
  fields: FieldDefinition[]
}

const tableKeys: CreatorTable[] = [
  'video_editor_projects',
  'video_editor_clients',
  'video_editor_earnings',
  'instagram_influencer_campaigns',
  'instagram_influencer_collaborations',
  'instagram_influencer_earnings',
]

const tableDefinitions: Record<CreatorTable, TableDefinition> = {
  video_editor_projects: {
    label: 'Editor projects',
    group: 'Video editor',
    description: 'Assign and maintain video production work.',
    staffLabel: 'Video editor',
    staffRole: 'editor',
    noun: 'project',
    icon: Briefcase,
    fields: [
      { key: 'editor_email', label: 'Assigned editor', type: 'staff', required: true },
      { key: 'project_title', label: 'Project title', type: 'text', required: true, placeholder: 'e.g. Summer launch reel' },
      { key: 'client_name', label: 'Client name', type: 'text', required: true },
      { key: 'project_type', label: 'Project type', type: 'text', required: true, placeholder: 'e.g. YouTube, Reel, Short-form' },
      { key: 'status', label: 'Status', type: 'select', required: true, options: ['Assigned', 'In Progress', 'Review', 'Completed', 'On Hold'] },
      { key: 'deadline', label: 'Deadline', type: 'date' },
      { key: 'video_duration', label: 'Video duration', type: 'text', placeholder: 'e.g. 60 seconds' },
      { key: 'format', label: 'Format', type: 'text', placeholder: 'e.g. 9:16 vertical' },
      { key: 'amount', label: 'Project amount', type: 'text', placeholder: 'e.g. ₹12,000' },
      { key: 'notes', label: 'Notes', type: 'textarea' },
    ],
  },
  video_editor_clients: {
    label: 'Editor clients',
    group: 'Video editor',
    description: 'Manage clients and the editor responsible for them.',
    staffLabel: 'Assigned editor',
    staffRole: 'editor',
    noun: 'client',
    icon: UsersRound,
    fields: [
      { key: 'client_name', label: 'Client name', type: 'text', required: true },
      { key: 'client_email', label: 'Client email', type: 'text', placeholder: 'name@example.com' },
      { key: 'company', label: 'Company', type: 'text' },
      { key: 'project_type', label: 'Project type', type: 'text' },
      { key: 'assigned_to_email', label: 'Assigned editor', type: 'staff', required: true },
      { key: 'status', label: 'Status', type: 'select', required: true, options: ['Assigned', 'In Progress', 'Completed', 'On Hold'] },
      { key: 'notes', label: 'Notes', type: 'textarea' },
    ],
  },
  video_editor_earnings: {
    label: 'Editor earnings',
    group: 'Video editor',
    description: 'Record earnings and keep payment state current.',
    staffLabel: 'Video editor',
    staffRole: 'editor',
    noun: 'earning',
    icon: Banknote,
    fields: [
      { key: 'editor_email', label: 'Video editor', type: 'staff', required: true },
      { key: 'project_title', label: 'Project title', type: 'text', required: true },
      { key: 'amount_earned', label: 'Amount earned', type: 'text', required: true, placeholder: 'e.g. ₹8,000' },
      { key: 'source', label: 'Source', type: 'text' },
      { key: 'paid', label: 'Payment completed', type: 'checkbox' },
      { key: 'paid_at', label: 'Paid date', type: 'date' },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
  },
  instagram_influencer_campaigns: {
    label: 'Influencer campaigns',
    group: 'Influencer',
    description: 'Assign and update brand campaigns and deliverables.',
    staffLabel: 'Influencer',
    staffRole: 'influencer',
    noun: 'campaign',
    icon: Camera,
    fields: [
      { key: 'influencer_email', label: 'Assigned influencer', type: 'staff', required: true },
      { key: 'brand_name', label: 'Brand name', type: 'text', required: true },
      { key: 'campaign_name', label: 'Campaign name', type: 'text', required: true },
      { key: 'platform', label: 'Platform', type: 'select', required: true, options: ['Instagram', 'YouTube', 'TikTok', 'Facebook', 'LinkedIn'] },
      { key: 'content_type', label: 'Content type', type: 'select', required: true, options: ['Reel', 'Post', 'Story', 'Video', 'Carousel'] },
      { key: 'status', label: 'Status', type: 'select', required: true, options: ['Assigned', 'In Progress', 'Review', 'Completed', 'On Hold'] },
      { key: 'deadline', label: 'Deadline', type: 'date' },
      { key: 'deliverables', label: 'Deliverables', type: 'textarea' },
      { key: 'rate', label: 'Rate', type: 'text', placeholder: 'e.g. ₹15,000' },
      { key: 'notes', label: 'Notes', type: 'textarea' },
    ],
  },
  instagram_influencer_collaborations: {
    label: 'Influencer collaborations',
    group: 'Influencer',
    description: 'Manage collaborators, deal types and progress.',
    staffLabel: 'Influencer',
    staffRole: 'influencer',
    noun: 'collaboration',
    icon: Handshake,
    fields: [
      { key: 'influencer_email', label: 'Assigned influencer', type: 'staff', required: true },
      { key: 'collaborator_name', label: 'Collaborator name', type: 'text', required: true },
      { key: 'collaborator_handle', label: 'Collaborator handle', type: 'text', placeholder: '@handle' },
      { key: 'collaboration_type', label: 'Collaboration type', type: 'select', required: true, options: ['Paid', 'Barter', 'Gifted'] },
      { key: 'status', label: 'Status', type: 'select', required: true, options: ['Proposed', 'Accepted', 'In Progress', 'Completed', 'Cancelled'] },
      { key: 'notes', label: 'Notes', type: 'textarea' },
    ],
  },
  instagram_influencer_earnings: {
    label: 'Influencer earnings',
    group: 'Influencer',
    description: 'Record campaign earnings and payment state.',
    staffLabel: 'Influencer',
    staffRole: 'influencer',
    noun: 'earning',
    icon: CircleDollarSign,
    fields: [
      { key: 'influencer_email', label: 'Influencer', type: 'staff', required: true },
      { key: 'campaign_name', label: 'Campaign name', type: 'text', required: true },
      { key: 'brand_name', label: 'Brand name', type: 'text', required: true },
      { key: 'amount_earned', label: 'Amount earned', type: 'text', required: true, placeholder: 'e.g. ₹15,000' },
      { key: 'source', label: 'Source', type: 'text' },
      { key: 'paid', label: 'Payment completed', type: 'checkbox' },
      { key: 'paid_at', label: 'Paid date', type: 'date' },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
  },
}

const inputClass =
  'mt-2 w-full rounded-lg border border-white/10 bg-[#111315] px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-white/60 focus:border-red-400/70 focus:ring-2 focus:ring-red-400/15 disabled:cursor-not-allowed disabled:opacity-60'

function emptyRows(): Record<CreatorTable, CreatorRow[]> {
  return {
    video_editor_projects: [],
    video_editor_clients: [],
    video_editor_earnings: [],
    instagram_influencer_campaigns: [],
    instagram_influencer_collaborations: [],
    instagram_influencer_earnings: [],
  }
}

function emptyFlags<T>(value: T): Record<CreatorTable, T> {
  return Object.fromEntries(tableKeys.map((key) => [key, value])) as Record<CreatorTable, T>
}

function staffFor(table: CreatorTable) {
  return tableDefinitions[table].staffRole === 'editor' ? VIDEO_EDITOR_EMAILS : INFLUENCER_EMAILS
}

function defaultValues(table: CreatorTable): FormValues {
  const values: FormValues = {}
  for (const field of tableDefinitions[table].fields) {
    if (field.type === 'checkbox') values[field.key] = false
    else if (field.type === 'staff') values[field.key] = staffFor(table)[0] ?? ''
    else if (field.type === 'select') values[field.key] = field.options?.[0] ?? ''
    else values[field.key] = ''
  }
  return values
}

function rowValues(table: CreatorTable, row: CreatorRow): FormValues {
  const values: FormValues = {}
  for (const field of tableDefinitions[table].fields) {
    const raw = row[field.key]
    if (field.type === 'checkbox') values[field.key] = Boolean(raw)
    else if (field.type === 'date') values[field.key] = typeof raw === 'string' ? raw.slice(0, 10) : ''
    else values[field.key] = typeof raw === 'string' ? raw : ''
  }
  return values
}

function makePayload(table: CreatorTable, values: FormValues): Record<string, string | boolean | null> {
  const payload: Record<string, string | boolean | null> = {}
  for (const field of tableDefinitions[table].fields) {
    const value = values[field.key]
    if (field.type === 'checkbox') {
      payload[field.key] = Boolean(value)
    } else {
      const text = typeof value === 'string' ? value.trim() : ''
      payload[field.key] = text
        ? field.type === 'date'
          ? `${text}T00:00:00.000Z`
          : text
        : null
    }
  }

  if (table.endsWith('_earnings')) {
    const isPaid = Boolean(values.paid)
    payload.paid_at = isPaid
      ? payload.paid_at || new Date().toISOString()
      : null
  }

  return payload
}

function displayValue(field: FieldDefinition, value: unknown): string {
  if (field.type === 'checkbox') return value ? 'Paid' : 'Unpaid'
  if (value === null || value === undefined || value === '') return '—'
  if (field.type === 'date' && typeof value === 'string') {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    }
  }
  return String(value)
}

function errorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return 'Unexpected database error'
}

export default function CreatorAssignmentsAdminPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [activeTable, setActiveTable] = useState<CreatorTable>('video_editor_projects')
  const [records, setRecords] = useState<Record<CreatorTable, CreatorRow[]>>(emptyRows)
  const [loading, setLoading] = useState<Record<CreatorTable, boolean>>(() => emptyFlags(false))
  const [loadErrors, setLoadErrors] = useState<Record<CreatorTable, string>>(() => emptyFlags(''))
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [editingId, setEditingId] = useState('')
  const [createValues, setCreateValues] = useState<FormValues>(() => defaultValues('video_editor_projects'))
  const [editValues, setEditValues] = useState<FormValues>({})
  const [operationError, setOperationError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let cancelled = false
    const verifyAdmin = async () => {
      try {
        const { data: { user }, error } = await supabase.auth.getUser()
        if (cancelled) return
        if (error || !user || !isAdminEmail(user.email)) {
          setChecking(false)
          router.replace('/login')
          return
        }
        setAuthorized(true)
        setChecking(false)
      } catch {
        if (!cancelled) {
          setChecking(false)
          router.replace('/login')
        }
      }
    }
    void verifyAdmin()
    return () => { cancelled = true }
  }, [router])

  useEffect(() => {
    if (!authorized) return
    let cancelled = false
    const loadAll = async () => {
      setLoading(emptyFlags(true))
      const results = await Promise.all(tableKeys.map(async (table) => {
        try {
          const { data, error } = await supabase
            .from(table)
            .select('*')
            .order('created_at', { ascending: false })
          return { table, data, error: error?.message ?? '' }
        } catch (error) {
          return { table, data: null, error: errorMessage(error) }
        }
      }))
      if (cancelled) return
      const nextRecords = emptyRows()
      const nextErrors = emptyFlags('')
      for (const result of results) {
        if (result.error) nextErrors[result.table] = result.error
        else nextRecords[result.table] = (result.data ?? []) as CreatorRow[]
      }
      setRecords(nextRecords)
      setLoadErrors(nextErrors)
      setLoading(emptyFlags(false))
    }
    void loadAll()
    return () => { cancelled = true }
  }, [authorized])

  const loadTable = async (table: CreatorTable) => {
    setLoading((current) => ({ ...current, [table]: true }))
    setLoadErrors((current) => ({ ...current, [table]: '' }))
    try {
      const { data, error } = await supabase.from(table).select('*').order('created_at', { ascending: false })
      if (error) throw error
      setRecords((current) => ({ ...current, [table]: (data ?? []) as CreatorRow[] }))
    } catch (error) {
      const detail = errorMessage(error)
      setLoadErrors((current) => ({ ...current, [table]: detail }))
    } finally {
      setLoading((current) => ({ ...current, [table]: false }))
    }
  }

  const saveRecord = async (event: FormEvent<HTMLFormElement>, editing = false, recordId?: string) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setOperationError('')
    setNotice('')
    try {
      const payload = makePayload(activeTable, editing ? editValues : createValues)
      const original = editing ? records[activeTable].find((row) => row.id === recordId) : undefined
      if (original) {
        for (const field of tableDefinitions[activeTable].fields) {
          const previous = original[field.key]
          if (field.type === 'date' && payload[field.key] !== null && typeof previous === 'string' && editValues[field.key] === previous.slice(0, 10)) {
            payload[field.key] = previous
          }
        }
      }
      let data: CreatorRow | null = null
      let error: { message: string } | null = null

      if (editing && recordId) {
        const result = await supabase.from(activeTable).update(payload).eq('id', recordId).select('*').single()
        data = result.data as CreatorRow | null
        error = result.error
      } else {
        const result = await supabase.from(activeTable).insert(payload).select('*').single()
        data = result.data as CreatorRow | null
        error = result.error
      }

      if (error) throw error
      if (!data) throw new Error('The database did not return the saved record. Refresh and check whether it was saved.')

      setRecords((current) => ({
        ...current,
        [activeTable]: editing
          ? current[activeTable].map((row) => row.id === data?.id ? data : row)
          : [data, ...current[activeTable]],
      }))
      if (editing) {
        setEditingId('')
        setEditValues({})
        setNotice(`${tableDefinitions[activeTable].noun[0].toUpperCase()}${tableDefinitions[activeTable].noun.slice(1)} updated.`)
      } else {
        setCreateValues(defaultValues(activeTable))
        setNotice(`${tableDefinitions[activeTable].noun[0].toUpperCase()}${tableDefinitions[activeTable].noun.slice(1)} saved.`)
      }
    } catch (error) {
      setOperationError(`Could not ${editing ? 'update' : 'create'} ${tableDefinitions[activeTable].noun}: ${errorMessage(error)}`)
    } finally {
      setSaving(false)
    }
  }

  const deleteRecord = async (row: CreatorRow) => {
    if (!window.confirm(`Delete this ${tableDefinitions[activeTable].noun}? This cannot be undone.`)) return
    setDeletingId(row.id)
    setOperationError('')
    setNotice('')
    try {
      const { error } = await supabase.from(activeTable).delete().eq('id', row.id).select('id').single()
      if (error) throw error
      setRecords((current) => ({
        ...current,
        [activeTable]: current[activeTable].filter((record) => record.id !== row.id),
      }))
      if (editingId === row.id) {
        setEditingId('')
        setEditValues({})
      }
      setNotice(`${tableDefinitions[activeTable].noun[0].toUpperCase()}${tableDefinitions[activeTable].noun.slice(1)} deleted.`)
    } catch (error) {
      setOperationError(`Could not delete ${tableDefinitions[activeTable].noun}: ${errorMessage(error)}`)
    } finally {
      setDeletingId('')
    }
  }

  const updateValue = (
    setter: Dispatch<SetStateAction<FormValues>>,
    key: string,
    value: string | boolean,
  ) => setter((current) => ({ ...current, [key]: value }))

  const renderFields = (
    table: CreatorTable,
    mode: 'new' | 'edit',
    values: FormValues,
    setter: Dispatch<SetStateAction<FormValues>>,
    disabled: boolean,
  ): ReactNode => tableDefinitions[table].fields.map((field) => {
    const id = `${mode}-${table}-${field.key}`
    const value = values[field.key]
    const shared = {
      id,
      name: field.key,
      required: field.required,
      disabled,
      className: inputClass,
    }

    return (
      <label key={field.key} htmlFor={id} className={field.type === 'textarea' ? 'block sm:col-span-2' : 'block'}>
        {field.type === 'checkbox' ? (
          <span className="flex min-h-[42px] items-center gap-3 text-sm font-medium text-white/80">
            <input
              {...shared}
              type="checkbox"
              checked={Boolean(value)}
              onChange={(event) => updateValue(setter, field.key, event.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-[#111315] accent-red-500 focus:ring-red-400"
            />
            {field.label}
          </span>
        ) : (
          <>
            <span className="text-xs font-semibold text-white/75">{field.label}{field.required ? ' *' : ''}</span>
            {field.type === 'textarea' ? (
              <textarea
                {...shared}
                rows={3}
                value={typeof value === 'string' ? value : ''}
                placeholder={field.placeholder}
                onChange={(event) => updateValue(setter, field.key, event.target.value)}
              />
            ) : field.type === 'select' || field.type === 'staff' ? (
              <select
                {...shared}
                value={typeof value === 'string' ? value : ''}
                onChange={(event) => updateValue(setter, field.key, event.target.value)}
              >
                {field.type === 'staff'
                  ? <>
                      {typeof value === 'string' && value && !(staffFor(table) as readonly string[]).includes(value) && <option value={value}>{value} (previously assigned)</option>}
                      {staffFor(table).map((email) => <option key={email} value={email}>{email}</option>)}
                    </>
                  : field.options?.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            ) : (
              <input
                {...shared}
                type={field.type === 'date' ? 'date' : 'text'}
                value={typeof value === 'string' ? value : ''}
                placeholder={field.placeholder}
                onChange={(event) => updateValue(setter, field.key, event.target.value)}
              />
            )}
          </>
        )}
      </label>
    )
  })

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-white">
        <div className="flex items-center gap-3 text-sm text-white/75"><Loader2 className="h-5 w-5 animate-spin text-red-400" />Verifying admin access…</div>
      </main>
    )
  }

  if (!authorized) return null

  const activeDefinition = tableDefinitions[activeTable]
  const ActiveIcon = activeDefinition.icon
  const data = records[activeTable]
  const totalRecords = tableKeys.reduce((total, key) => total + records[key].length, 0)
  const editorCount = records.video_editor_projects.length + records.video_editor_clients.length + records.video_editor_earnings.length
  const influencerCount = records.instagram_influencer_campaigns.length + records.instagram_influencer_collaborations.length + records.instagram_influencer_earnings.length

  return (
    <main className="min-h-screen bg-[#0a0a0a] text-white">
      <header className="border-b border-white/[0.08] bg-[#0a0a0a]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/admin" aria-label="Back to admin dashboard" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-white/75 transition hover:border-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <p className="text-[0.62rem] font-bold uppercase tracking-[0.22em] text-red-400">Brandnest / Admin</p>
              <h1 className="truncate text-lg font-bold tracking-tight sm:text-xl">Creator assignments</h1>
            </div>
          </div>
          <Link href="/admin" className="hidden items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm font-medium text-white/70 transition hover:bg-white/[0.05] hover:text-white sm:inline-flex">
            <ArrowLeft className="h-4 w-4" />Dashboard
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <section className="flex flex-col justify-between gap-5 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm text-white/65">Assignment desk</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Manage creator work</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">
              Assign editor and influencer work, manage client relationships, and keep earnings and payment records accurate.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 sm:self-auto">
            <ClipboardList className="h-4 w-4 text-red-300" />
            <span className="text-sm font-semibold tabular-nums">{totalRecords}</span>
            <span className="text-xs text-white/65">records</span>
          </div>
        </section>

        <section aria-label="Creator record totals" className="grid gap-3 py-5 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-lg border border-white/[0.08] bg-white/[0.025] px-4 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-400/10 text-sky-300"><Briefcase className="h-4 w-4" /></span>
            <div><p className="text-lg font-bold tabular-nums text-white">{editorCount}</p><p className="text-xs text-white/65">Video editor records</p></div>
            <span className="ml-auto text-xs text-white/60">{VIDEO_EDITOR_EMAILS.length} staff</span>
          </div>
          <div className="flex items-center gap-3 rounded-lg border border-white/[0.08] bg-white/[0.025] px-4 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-pink-400/10 text-pink-300"><Camera className="h-4 w-4" /></span>
            <div><p className="text-lg font-bold tabular-nums text-white">{influencerCount}</p><p className="text-xs text-white/65">Influencer records</p></div>
            <span className="ml-auto text-xs text-white/60">{INFLUENCER_EMAILS.length} staff</span>
          </div>
        </section>

        {operationError && <p role="alert" className="mb-4 rounded-lg border border-red-400/25 bg-red-500/[0.08] px-4 py-3 text-sm text-red-100">{operationError}</p>}
        {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-400/20 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-100"><Check className="h-4 w-4 shrink-0" />{notice}</p>}

        <section className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0e1011]">
          <div className="border-b border-white/[0.08] px-4 pt-4 sm:px-5">
            <div className="flex gap-2 overflow-x-auto pb-3" role="tablist" aria-label="Creator data">
              {tableKeys.map((table) => {
                const definition = tableDefinitions[table]
                const TabIcon = definition.icon
                const selected = activeTable === table
                return (
                  <button
                    key={table}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      setActiveTable(table)
                      setCreateValues(defaultValues(table))
                      setEditingId('')
                      setEditValues({})
                      setOperationError('')
                      setNotice('')
                    }}
                    className={`flex shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 ${
                      selected ? 'border-red-400/35 bg-red-500/[0.09] text-red-100' : 'border-transparent text-white/70 hover:border-white/10 hover:bg-white/[0.03] hover:text-white/85'
                    }`}
                  >
                    <TabIcon className="h-3.5 w-3.5" />
                    {definition.label}
                    <span className="rounded bg-black/25 px-1.5 py-0.5 text-[10px] tabular-nums text-white/75">{records[table].length}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid gap-6 p-4 sm:p-5 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
            <section aria-labelledby="create-record-title" className="h-fit rounded-lg border border-white/[0.08] bg-white/[0.018] p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-500/10 text-red-300"><Plus className="h-4 w-4" /></span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-red-300/80">New record · {activeDefinition.group}</p>
                  <h3 id="create-record-title" className="mt-1 text-base font-semibold">{activeDefinition.label}</h3>
                  <p className="mt-1 text-xs leading-5 text-white/65">{activeDefinition.description}</p>
                </div>
              </div>
              <form className="mt-5 space-y-4" onSubmit={(event) => void saveRecord(event)}>
                <div className="grid gap-3 sm:grid-cols-2">{renderFields(activeTable, 'new', createValues, setCreateValues, saving)}</div>
                <button type="submit" disabled={saving} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-wait disabled:opacity-60 sm:w-auto">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {saving ? 'Saving…' : `Create ${activeDefinition.noun}`}
                </button>
              </form>
            </section>

            <section aria-labelledby="records-title" className="min-w-0">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ActiveIcon className="h-4 w-4 text-red-300" />
                  <div>
                    <h3 id="records-title" className="text-base font-semibold">{activeDefinition.label}</h3>
                    <p className="mt-0.5 text-xs text-white/65">{data.length} records · ordered newest first</p>
                  </div>
                </div>
                <button type="button" onClick={() => void loadTable(activeTable)} disabled={loading[activeTable]} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-2 text-xs font-medium text-white/75 transition hover:bg-white/[0.04] hover:text-white disabled:opacity-50">
                  <RefreshCw className={`h-3.5 w-3.5 ${loading[activeTable] ? 'animate-spin' : ''}`} />Refresh
                </button>
              </div>

              {loadErrors[activeTable] && (
                <div role="alert" className="mt-4 rounded-lg border border-red-400/25 bg-red-500/[0.08] p-4">
                  <p className="text-sm font-semibold text-red-100">Could not load {activeDefinition.label.toLowerCase()}.</p>
                  <p className="mt-1 break-words text-xs leading-5 text-red-100/85">{loadErrors[activeTable]}</p>
                  <button type="button" onClick={() => void loadTable(activeTable)} className="mt-3 text-xs font-semibold text-red-200 underline underline-offset-2">Try again</button>
                </div>
              )}

              {loading[activeTable] ? (
                <div role="status" className="mt-4 flex min-h-48 items-center justify-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.015] text-sm text-white/65">
                  <Loader2 className="h-4 w-4 animate-spin text-red-300" />Loading records…
                </div>
              ) : loadErrors[activeTable] ? null : data.length === 0 ? (
                <div className="mt-4 rounded-lg border border-dashed border-white/[0.12] px-5 py-12 text-center">
                  <ActiveIcon className="mx-auto h-7 w-7 text-white/45" />
                  <p className="mt-3 text-sm font-medium text-white/75">No {activeDefinition.label.toLowerCase()} yet</p>
                  <p className="mt-1 text-xs text-white/65">Create the first record using the form.</p>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {data.map((row) => {
                    const editing = editingId === row.id
                    return (
                      <article key={row.id} className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-4 transition hover:border-white/[0.14]">
                        {editing ? (
                          <>
                            <div className="mb-4 flex items-center justify-between gap-3">
                              <div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300/80">Editing record</p><p className="mt-1 text-xs text-white/65">Update the details below, then save.</p></div>
                              <button type="button" onClick={() => { setEditingId(''); setEditValues({}) }} className="rounded-md px-2 py-1 text-xs text-white/75 hover:bg-white/[0.05] hover:text-white">Cancel</button>
                            </div>
                            <form onSubmit={(event) => void saveRecord(event, true, row.id)} className="space-y-4">
                              <div className="grid gap-3 sm:grid-cols-2">{renderFields(activeTable, 'edit', editValues, setEditValues, saving)}</div>
                              <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-60">
                                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                                {saving ? 'Saving…' : 'Save changes'}
                              </button>
                            </form>
                          </>
                        ) : (
                          <>
                            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                              <div className="grid min-w-0 flex-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                                {activeDefinition.fields.map((field) => {
                                  const value = row[field.key]
                                  if (value === null || value === undefined || value === '') return null
                                  return (
                                    <div key={field.key} className={field.type === 'textarea' ? 'sm:col-span-2' : ''}>
                                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/65">{field.label}</p>
                                      <p className={`mt-1 break-words text-xs leading-5 ${field.key === 'paid' ? (value ? 'font-semibold text-emerald-300' : 'text-amber-200') : 'text-white/80'}`}>
                                        {displayValue(field, value)}
                                      </p>
                                    </div>
                                  )
                                })}
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-start">
                                <button
                                  type="button"
                                  onClick={() => { setEditingId(row.id); setEditValues(rowValues(activeTable, row)); setOperationError(''); setNotice('') }}
                                  className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-2 text-xs font-medium text-white/75 transition hover:border-white/20 hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                                >
                                  <Pencil className="h-3.5 w-3.5" />Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void deleteRecord(row)}
                                  disabled={deletingId === row.id}
                                  aria-label={`Delete ${activeDefinition.noun}`}
                                  className="inline-flex items-center justify-center rounded-md border border-red-300/15 p-2 text-red-200/85 transition hover:border-red-300/30 hover:bg-red-500/10 hover:text-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:opacity-50"
                                >
                                  {deletingId === row.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                                </button>
                              </div>
                            </div>
                            <p className="mt-3 border-t border-white/[0.06] pt-2.5 text-[10px] text-white/60">
                              Added {new Date(row.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </p>
                          </>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        </section>

        <p className="mt-4 text-xs leading-5 text-white/60">
          Assignment controls are limited to role-assigned staff. Database row-level security remains authoritative for all changes.
        </p>
      </div>
    </main>
  )
}
