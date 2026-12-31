'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Activity,
  AlertCircle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  FileText,
  Inbox,
  LoaderCircle,
  Mail,
  MailCheck,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { isAdminEmail } from '@/lib/roles'
import { brandnestCorporateHtml, brandnestCorporateText, brandnestHtmlForBody, brandnestTextForBody } from '@/lib/corporate-mail/brandnest-template'
import { supabase } from '@/lib/supabase'
import { isValidScheduleTime, minimumScheduleLocal } from './schedule-time'
import { deliveryModeError, type DeliveryMode } from './delivery-mode'
import { preferredSenderId } from './sender-default'
import { canRetryFailedMessage } from './retry-eligibility'
import { appendGroupRecipients, groupInputError, recipientsFromInput, type GroupRecipient, type RecipientGroup } from './recipient-groups'

type Section = 'compose' | 'history' | 'templates' | 'groups' | 'senders' | 'automations' | 'analytics' | 'audit'
type MessageStatus =
  | 'draft'
  | 'scheduled'
  | 'queued'
  | 'sending'
  | 'accepted'
  | 'delivered'
  | 'deferred'
  | 'bounced'
  | 'complained'
  | 'failed'
  | 'cancelled'
  | 'unknown'

type MessageRecord = {
  id: string
  subject: string
  status: MessageStatus
  html?: string
  text_body?: string
  to_recipients?: { email: string; name?: string }[]
  cc_recipients?: { email: string; name?: string }[]
  bcc_recipients?: { email: string; name?: string }[]
  delivery_mode?: DeliveryMode
  from_identity_id?: string | null
  signature_id?: string | null
  template_id?: string | null
  personalization?: { recipientEmail: string; variables: Record<string, string> }[]
  created_at?: string
  scheduled_at?: string | null
  updated_at?: string
  [key: string]: unknown
}

type MessageInput = {
  subject: string
  html: string
  text_body?: string
  to: { email: string; name?: string }[]
  cc?: { email: string; name?: string }[]
  bcc?: { email: string; name?: string }[]
  deliveryMode: DeliveryMode
  fromIdentityId?: string
  signatureId?: string
  templateId?: string
  personalization?: { recipientEmail: string; variables: Record<string, string> }[]
}

type AttachmentRecord = {
  id: string
  message_id?: string
  file_name: string
  mime_type: string
  file_size: number
  created_at?: string
}

type ContactRecord = {
  id: string
  name: string
  email: string
  source: 'manual' | 'crm_clients' | 'orders' | 'hr_candidates' | 'customer_messages'
}

type ApiResult<T> = { data: T | null; error: string | null }

const API_ROOT = '/api/admin/corporate-mail'

const sections: {
  id: Section
  label: string
  description: string
  icon: typeof Mail
}[] = [
  { id: 'compose', label: 'Compose', description: 'Write a message', icon: Plus },
  { id: 'history', label: 'History', description: 'Drafts and delivery', icon: Inbox },
  { id: 'templates', label: 'Templates', description: 'Reusable messages', icon: FileText },
  { id: 'groups', label: 'Recipient groups', description: 'Saved custom lists', icon: Users },
  { id: 'senders', label: 'Senders', description: 'Identities and signatures', icon: Settings2 },
  { id: 'automations', label: 'Automations', description: 'Contact acknowledgements', icon: RefreshCw },
  { id: 'analytics', label: 'Analytics', description: 'Delivery overview', icon: BarChart3 },
  { id: 'audit', label: 'Audit log', description: 'Administrative activity', icon: Activity },
]

const statusPresentation: Record<MessageStatus, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'border-slate-400/20 bg-slate-400/10 text-slate-200' },
  scheduled: { label: 'Scheduled', className: 'border-amber-300/20 bg-amber-300/10 text-amber-200' },
  queued: { label: 'Queued', className: 'border-sky-300/20 bg-sky-300/10 text-sky-200' },
  sending: { label: 'Sending', className: 'border-sky-300/20 bg-sky-300/10 text-sky-200' },
  accepted: { label: 'Accepted · not delivered', className: 'border-blue-300/20 bg-blue-300/10 text-blue-200' },
  delivered: { label: 'Delivered', className: 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200' },
  deferred: { label: 'Deferred', className: 'border-amber-300/20 bg-amber-300/10 text-amber-200' },
  bounced: { label: 'Bounced', className: 'border-orange-300/20 bg-orange-300/10 text-orange-200' },
  complained: { label: 'Complaint', className: 'border-orange-300/20 bg-orange-300/10 text-orange-200' },
  failed: { label: 'Failed', className: 'border-red-300/20 bg-red-300/10 text-red-200' },
  cancelled: { label: 'Cancelled', className: 'border-slate-400/20 bg-slate-400/10 text-slate-200' },
  unknown: { label: 'Unknown · investigate', className: 'border-red-300/30 bg-red-400/10 text-red-100' },
}

function isMessageStatus(value: unknown): value is MessageStatus {
  return typeof value === 'string' && value in statusPresentation
}

function asMessageRecord(value: unknown): MessageRecord | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || typeof record.subject !== 'string') return null
  return {
    ...record,
    id: record.id,
    subject: record.subject,
    status: isMessageStatus(record.status) ? record.status : 'unknown',
  }
}

function contactSourceLabel(source: ContactRecord['source']) {
  const labels: Record<ContactRecord['source'], string> = {
    manual: 'Manual contacts',
    crm_clients: 'CRM clients',
    orders: 'Orders',
    hr_candidates: 'HR candidates',
    customer_messages: 'Customer messages',
  }
  return labels[source]
}

function bytesLabel(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function statusBadge(status: MessageStatus) {
  const presentation = statusPresentation[status]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold tracking-wide ${presentation.className}`}>
      {status === 'delivered' ? <MailCheck size={13} /> : null}
      {status === 'unknown' ? <AlertCircle size={13} /> : null}
      {presentation.label}
    </span>
  )
}

function formatDate(value: unknown, includeTime = false) {
  if (typeof value !== 'string' || !value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(includeTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  })
}

function textFromHtml(value: string) {
  return value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

async function requestApi<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession()
  if (sessionError || !session?.access_token) {
    return { data: null, error: 'Your admin session has expired. Sign in again to continue.' }
  }

  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${session.access_token}`)
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  try {
    const response = await fetch(`${API_ROOT}${path}`, { ...init, headers })
    const payload = response.status === 204 ? null : await response.json().catch(() => null)
    if (!response.ok) {
      const error = (payload as { error?: { message?: string } } | null)?.error
      return {
        data: null,
        error: error?.message || `Request failed (${response.status}). Please try again.`,
      }
    }
    return { data: payload as T, error: null }
  } catch {
    return {
      data: null,
      error: 'The request could not be confirmed. Check the message status before attempting another action.',
    }
  }
}

function IconButton({
  label,
  onClick,
  children,
  disabled = false,
  autoFocus = false,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
  disabled?: boolean
  autoFocus?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      autoFocus={autoFocus}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-white/75 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  )
}

function FormLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-2 block text-xs font-semibold uppercase tracking-[0.12em] text-white/75">
      {children}
    </label>
  )
}

function Field({
  label,
  id,
  value,
  onChange,
  placeholder,
  type = 'text',
  required = false,
  hint,
  disabled = false,
}: {
  label: string
  id: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: string
  required?: boolean
  hint?: string
  disabled?: boolean
}) {
  return (
    <div>
      <FormLabel htmlFor={id}>{label}{required ? <span className="ml-1 text-red-300">*</span> : null}</FormLabel>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        className="w-full rounded-lg border border-white/10 bg-[#111214] px-3.5 py-3 text-sm text-white outline-none transition placeholder:text-white/70 focus:border-red-400/60 focus:ring-2 focus:ring-red-500/15 disabled:cursor-not-allowed disabled:opacity-50"
      />
      {hint ? <p className="mt-1.5 text-xs text-white/70">{hint}</p> : null}
    </div>
  )
}

function LoadingPanel({ label = 'Loading workspace' }: { label?: string }) {
  return (
    <div className="flex min-h-72 flex-col items-center justify-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] text-sm text-white/75" role="status">
      <LoaderCircle className="animate-spin text-red-300" size={22} />
      {label}…
    </div>
  )
}

function EmptyPanel({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof Inbox
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex min-h-72 flex-col items-center justify-center px-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-white/75">
        <Icon size={20} />
      </div>
      <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
      <p className="mt-1 max-w-sm text-sm leading-6 text-white/75">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

export default function CorporateMailDashboard() {
  const router = useRouter()
  const [authorized, setAuthorized] = useState(false)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [authError, setAuthError] = useState('')
  const [activeSection, setActiveSection] = useState<Section>('compose')
  const [notice, setNotice] = useState('')
  const [requestError, setRequestError] = useState('')
  const [isWorking, setIsWorking] = useState(false)

  const [subject, setSubject] = useState('')
  const [html, setHtml] = useState('')
  const [plainText, setPlainText] = useState('')
  const [to, setTo] = useState('')
  const [cc, setCc] = useState('')
  const [bcc, setBcc] = useState('')
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('standard')
  const [fromIdentityId, setFromIdentityId] = useState('')
  const [signatureId, setSignatureId] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [sensitive, setSensitive] = useState(false)
  const [personalization, setPersonalization] = useState(false)
  const [personalizationRows, setPersonalizationRows] = useState([{ recipientEmail: '', variable: '', value: '' }])
  const [editingId, setEditingId] = useState<string | null>(null)
  const draftRequestKey = useRef<{ key: string; body: string } | null>(null)
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [uploadedFiles, setUploadedFiles] = useState<AttachmentRecord[]>([])
  const [uploadingFile, setUploadingFile] = useState(false)
  const [attachmentUploadUncertain, setAttachmentUploadUncertain] = useState(false)
  const [letterTitle, setLetterTitle] = useState('')
  const [letterBody, setLetterBody] = useState('')
  const [safePreviewHtml, setSafePreviewHtml] = useState('')
  const [previewError, setPreviewError] = useState('')
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const previewRequestId = useRef(0)
  const [aiCategory, setAiCategory] = useState<'professional' | 'concise' | 'friendly' | 'formal'>('professional')
  const [aiLoading, setAiLoading] = useState(false)
  const [showContacts, setShowContacts] = useState(false)
  const [contactSource, setContactSource] = useState('')
  const [contactSearch, setContactSearch] = useState('')
  const [contacts, setContacts] = useState<ContactRecord[]>([])
  const [contactsCursor, setContactsCursor] = useState<string | null>(null)
  const [contactsLoading, setContactsLoading] = useState(false)
  const [contactsError, setContactsError] = useState('')
  const [contactFormOpen, setContactFormOpen] = useState(false)
  const [contactDraft, setContactDraft] = useState({ name: '', email: '' })
  const [savingContact, setSavingContact] = useState(false)
  const [groups, setGroups] = useState<RecipientGroup[]>([])
  const [groupsLoading, setGroupsLoading] = useState(false)
  const [groupsError, setGroupsError] = useState('')
  const [groupSaving, setGroupSaving] = useState(false)
  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [groupName, setGroupName] = useState('')
  const [groupRecipients, setGroupRecipients] = useState<GroupRecipient[]>([{ email: '', name: '' }])

  const [messages, setMessages] = useState<MessageRecord[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [previousCursors, setPreviousCursors] = useState<(string | null)[]>([])
  const [historyCursor, setHistoryCursor] = useState<string | null>(null)
  const [historyStatus, setHistoryStatus] = useState('')
  const [historySearch, setHistorySearch] = useState('')
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [selectedMessage, setSelectedMessage] = useState<MessageRecord | null>(null)
  const [selectedDeliveries, setSelectedDeliveries] = useState<Record<string, unknown>[]>([])
  const [selectedAttachments, setSelectedAttachments] = useState<AttachmentRecord[]>([])
  const [showDetails, setShowDetails] = useState(false)
  const [confirmAction, setConfirmAction] = useState<'send' | 'schedule' | 'reschedule' | 'retry' | null>(null)
  const [decisionAuthorized, setDecisionAuthorized] = useState(false)
  const [contentAccurate, setContentAccurate] = useState(false)
  const [sensitiveConfirmed, setSensitiveConfirmed] = useState(false)
  const [scheduleAt, setScheduleAt] = useState('')
  const [scheduleMin, setScheduleMin] = useState('')
  const [scheduleError, setScheduleError] = useState('')

  const [resourceLoading, setResourceLoading] = useState(false)
  const [resourceError, setResourceError] = useState('')
  const [resourceItems, setResourceItems] = useState<Record<string, unknown>[]>([])
  const [senderIdentities, setSenderIdentities] = useState<Record<string, unknown>[]>([])
  const [signatures, setSignatures] = useState<Record<string, unknown>[]>([])
  const [resourceCursor, setResourceCursor] = useState<string | null>(null)
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null)
  const [analyticsRange, setAnalyticsRange] = useState('30')
  const [templateDraft, setTemplateDraft] = useState({ name: '', subject: '', html: '', text_body: '', sensitive: true })
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null)
  const [identityDraft, setIdentityDraft] = useState({ name: 'Brandnest', email: 'noreply@brandnest.in' })
  const [editingIdentityId, setEditingIdentityId] = useState<string | null>(null)
  const [signatureDraft, setSignatureDraft] = useState({ name: '', html: '', text_body: '' })
  const [editingSignatureId, setEditingSignatureId] = useState<string | null>(null)
  const [composeTemplates, setComposeTemplates] = useState<Record<string, unknown>[]>([])
  const [itemBusy, setItemBusy] = useState<string | null>(null)
  const [automation, setAutomation] = useState<{ enabled: boolean; template_id: string | null; from_identity_id: string | null } | null>(null)
  const [automationRuns, setAutomationRuns] = useState<Record<string, unknown>[]>([])
  const [automationEnabled, setAutomationEnabled] = useState(false)
  const [automationTemplate, setAutomationTemplate] = useState('')
  const [automationSender, setAutomationSender] = useState('')
  const [automationTemplates, setAutomationTemplates] = useState<Record<string, unknown>[]>([])

  const defaultIdentityId = preferredSenderId(senderIdentities)
  const effectiveFromIdentityId = fromIdentityId || defaultIdentityId

  const setError = useCallback((message: string) => {
    setRequestError(message)
    setNotice('')
  }, [])

  useEffect(() => {
    let active = true
    void (async () => {
      const { data: { user }, error } = await supabase.auth.getUser()
      if (!active) return
      if (error || !user || !isAdminEmail(user.email)) {
        if (!user || !isAdminEmail(user?.email)) {
          router.replace('/login')
        } else {
          setAuthError('Could not verify your admin session. Refresh the page or sign in again.')
        }
        setCheckingAuth(false)
        return
      }
      setAuthorized(true)
      setCheckingAuth(false)
    })()
    return () => { active = false }
  }, [router])

  const loadHistory = useCallback(async (cursor: string | null, status: string) => {
    setHistoryLoading(true)
    setHistoryError('')
    setRequestError('')
    const params = new URLSearchParams({ limit: '25' })
    if (cursor) params.set('cursor', cursor)
    if (status) params.set('status', status)
    const result = await requestApi<{ items?: unknown[]; nextCursor?: string | null }>(`/messages?${params.toString()}`)
    if (result.error) {
      setHistoryError(result.error)
      setRequestError(result.error)
    } else {
      const records = Array.isArray(result.data?.items)
        ? result.data.items.map(asMessageRecord).filter((item): item is MessageRecord => item !== null)
        : []
      setMessages(records)
      setNextCursor(typeof result.data?.nextCursor === 'string' ? result.data.nextCursor : null)
    }
    setHistoryLoading(false)
  }, [])

  const loadResources = useCallback(async (section: Section, cursor: string | null = null) => {
    setResourceLoading(true)
    setResourceError('')
    const params = new URLSearchParams()
    if (section === 'audit') params.set('limit', '25')
    if (cursor) params.set('cursor', cursor)
    let path = ''
    if (section === 'templates') path = '/templates'
    if (section === 'senders') path = '/identities'
    if (section === 'audit') path = '/audit'
    if (!path) {
      setResourceLoading(false)
      return
    }
    const query = params.toString()
    const result = await requestApi<{ items?: unknown[]; nextCursor?: string | null }>(`${path}${query ? `?${query}` : ''}`)
    if (result.error) {
      setResourceError(result.error)
    } else {
      const data = result.data
      const entries = Array.isArray(data?.items) ? data.items : []
      setResourceItems(entries.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object'))
      setResourceCursor(typeof data?.nextCursor === 'string' ? data.nextCursor : null)
    }
    setResourceLoading(false)
  }, [])

  const loadSignatures = useCallback(async () => {
    setResourceLoading(true)
    setResourceError('')
    const [identityResult, signatureResult] = await Promise.all([
      requestApi<{ items?: unknown[] }>('/identities'),
      requestApi<{ items?: unknown[] }>('/signatures'),
    ])
    if (identityResult.error || signatureResult.error) {
      setResourceError(identityResult.error || signatureResult.error || 'Could not load sender settings.')
    } else {
      const identities = Array.isArray(identityResult.data?.items) ? identityResult.data.items : []
      const signatureRows = Array.isArray(signatureResult.data?.items) ? signatureResult.data.items : []
      setSenderIdentities(identities.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object'))
      setSignatures(signatureRows.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object'))
    }
    setResourceLoading(false)
  }, [])

  const loadComposeOptions = useCallback(async () => {
    const [templateResult, identityResult, signatureResult] = await Promise.all([
      requestApi<{ items?: unknown[] }>('/templates'),
      requestApi<{ items?: unknown[] }>('/identities'),
      requestApi<{ items?: unknown[] }>('/signatures'),
    ])
    if (templateResult.error || identityResult.error || signatureResult.error) {
      setResourceError(templateResult.error || identityResult.error || signatureResult.error || 'Could not load message options.')
      return
    }
    const templates = Array.isArray(templateResult.data?.items) ? templateResult.data.items : []
    const identities = Array.isArray(identityResult.data?.items) ? identityResult.data.items : []
    const signatureRows = Array.isArray(signatureResult.data?.items) ? signatureResult.data.items : []
    setComposeTemplates(templates.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object' && (item as Record<string, unknown>).archived !== true))
    setSenderIdentities(identities.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object'))
    setSignatures(signatureRows.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object'))
  }, [])

  const loadGroups = useCallback(async () => {
    setGroupsLoading(true)
    setGroupsError('')
    const result = await requestApi<{ items?: unknown }>('/groups')
    if (result.error || !Array.isArray(result.data?.items) || !result.data.items.every((item: unknown) =>
      !!item && typeof item === 'object' && typeof (item as RecipientGroup).id === 'string' &&
      typeof (item as RecipientGroup).name === 'string' && Array.isArray((item as RecipientGroup).recipients) &&
      (item as RecipientGroup).recipients.every((recipient) =>
        !!recipient && typeof recipient.email === 'string' && (recipient.name === undefined || typeof recipient.name === 'string'))
    )) {
      setGroups([])
      setGroupsError(result.error || 'Could not load recipient groups: the response was incomplete.')
    } else {
      setGroups(result.data.items as RecipientGroup[])
    }
    setGroupsLoading(false)
  }, [setGroupsError])

  const saveGroup = async () => {
    const validation = groupInputError(groupName, groupRecipients)
    if (validation) {
      setGroupsError(validation)
      return
    }
    setGroupSaving(true)
    setGroupsError('')
    const result = await requestApi<{ group?: RecipientGroup }>(editingGroupId ? `/groups/${encodeURIComponent(editingGroupId)}` : '/groups', {
      method: editingGroupId ? 'PATCH' : 'POST',
      body: JSON.stringify({
        name: groupName.trim(),
        recipients: groupRecipients.map((recipient) => ({
          email: recipient.email.trim(),
          ...(recipient.name?.trim() ? { name: recipient.name.trim() } : {}),
        })),
      }),
    })
    setGroupSaving(false)
    if (result.error || !result.data?.group?.id) {
      setGroupsError(`${result.error || 'The group save could not be confirmed.'} Refresh the list before trying again.`)
      return
    }
    setEditingGroupId(null)
    setGroupName('')
    setGroupRecipients([{ email: '', name: '' }])
    setNotice('Recipient group saved. No email was sent.')
    await loadGroups()
  }

  const deleteGroup = async (group: RecipientGroup) => {
    if (!window.confirm(`Delete "${group.name}"? This will not change existing messages.`)) return
    setGroupSaving(true)
    setGroupsError('')
    const result = await requestApi<{ deleted?: boolean }>(`/groups/${encodeURIComponent(group.id)}`, { method: 'DELETE' })
    setGroupSaving(false)
    if (result.error || result.data?.deleted !== true) {
      setError(`${result.error || 'The group deletion could not be confirmed.'} Refresh the list before trying again.`)
      return
    }
    if (editingGroupId === group.id) {
      setEditingGroupId(null)
      setGroupName('')
      setGroupRecipients([{ email: '', name: '' }])
    }
    if (selectedGroupId === group.id) setSelectedGroupId('')
    setNotice('Recipient group deleted. Existing messages are unchanged.')
    await loadGroups()
  }

  const loadAutomation = useCallback(async () => {
    setResourceLoading(true)
    setResourceError('')
    const [result, templateResult, identityResult] = await Promise.all([
      requestApi<{ automation?: { enabled: boolean; template_id: string | null; from_identity_id: string | null }; runs?: Record<string, unknown>[] }>('/automations/contact-submitted'),
      requestApi<{ items?: Record<string, unknown>[] }>('/templates'),
      requestApi<{ items?: Record<string, unknown>[] }>('/identities'),
    ])
    if (result.error || templateResult.error || identityResult.error || !result.data?.automation) {
      setResourceError(result.error || templateResult.error || identityResult.error || 'Could not load automation settings.')
    } else {
      const current = result.data.automation
      setAutomation(current)
      setAutomationEnabled(current.enabled)
      setAutomationTemplate(current.template_id || '')
      setAutomationSender(current.from_identity_id || '')
      setAutomationRuns(Array.isArray(result.data.runs) ? result.data.runs : [])
      setAutomationTemplates((templateResult.data?.items || []).filter((item) => item.archived === false && item.sensitive === false))
      setSenderIdentities(identityResult.data?.items || [])
    }
    setResourceLoading(false)
  }, [setAutomationEnabled, setAutomationTemplate, setAutomationSender])

  const saveAutomation = async () => {
    if (automationEnabled && (!automationTemplate || !automationSender)) {
      setError('Choose an active non-sensitive template and verified sender before enabling automation.')
      return
    }
    setIsWorking(true)
    setRequestError('')
    const result = await requestApi<{ automation?: { enabled: boolean; template_id: string | null; from_identity_id: string | null } }>('/automations/contact-submitted', {
      method: 'PATCH',
      body: JSON.stringify({ enabled: automationEnabled, templateId: automationTemplate || null, fromIdentityId: automationSender || null }),
    })
    setIsWorking(false)
    if (result.error || !result.data?.automation) {
      setError(result.error || 'Could not save automation settings.')
      return
    }
    setAutomation(result.data.automation)
    setNotice(result.data.automation.enabled ? 'Contact acknowledgement automation enabled.' : 'Contact acknowledgement automation disabled.')
    void loadAutomation()
  }

  const loadAnalytics = useCallback(async () => {
    setResourceLoading(true)
    setResourceError('')
    const toDate = new Date()
    const fromDate = new Date()
    fromDate.setDate(toDate.getDate() - Number(analyticsRange))
    const params = new URLSearchParams({ from: fromDate.toISOString().slice(0, 10), to: toDate.toISOString().slice(0, 10) })
    const result = await requestApi<Record<string, unknown>>(`/analytics?${params.toString()}`)
    if (result.error) {
      setResourceError(result.error)
    } else {
      setAnalytics(result.data)
    }
    setResourceLoading(false)
  }, [analyticsRange])

  useEffect(() => {
    if (!authorized) return
    const timer = window.setTimeout(() => {
      if (activeSection === 'compose') {
        void loadComposeOptions()
        void loadGroups()
      } else if (activeSection === 'history') {
        void loadHistory(historyCursor, historyStatus)
      } else if (activeSection === 'templates' || activeSection === 'senders' || activeSection === 'audit') {
        if (activeSection === 'senders') void loadSignatures()
        else void loadResources(activeSection)
      } else if (activeSection === 'analytics') {
        void loadAnalytics()
      } else if (activeSection === 'automations') {
        void loadAutomation()
      } else if (activeSection === 'groups') {
        void loadGroups()
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [activeSection, authorized, historyCursor, historyStatus, loadAnalytics, loadAutomation, loadComposeOptions, loadGroups, loadHistory, loadResources, loadSignatures])

  const clearComposer = () => {
    setSubject('')
    setHtml('')
    setPlainText('')
    setTo('')
    setCc('')
    setBcc('')
    setDeliveryMode('standard')
    setFromIdentityId('')
    setSignatureId('')
    setTemplateId('')
    setSensitive(false)
    setPersonalization(false)
    setPersonalizationRows([{ recipientEmail: '', variable: '', value: '' }])
    setEditingId(null)
    draftRequestKey.current = null
    setPendingFiles([])
    setUploadedFiles([])
    setAttachmentUploadUncertain(false)
    setLetterTitle('')
    setLetterBody('')
    setSafePreviewHtml('')
    setPreviewError('')
  }

  const requestSafePreview = (value: string) => {
    if (previewTimer.current) clearTimeout(previewTimer.current)
    const requestId = ++previewRequestId.current
    setSafePreviewHtml('')
    setPreviewError('')
    if (!value.trim()) return
    previewTimer.current = setTimeout(() => {
      void requestApi<{ html?: string }>('/preview', {
        method: 'POST',
        body: JSON.stringify({ html: value }),
      }).then((result) => {
        if (requestId !== previewRequestId.current) return
        if (result.error || typeof result.data?.html !== 'string') {
          setPreviewError(result.error || 'A safe preview is unavailable.')
          return
        }
        setSafePreviewHtml(result.data.html)
      })
    }, 350)
  }

  const requestCompositionPreview = (bodyHtml = html, selectedSignatureId = signatureId) => {
    const signature = signatures.find((item) => item.id === selectedSignatureId)
    const signatureHtml = typeof signature?.html === 'string' ? signature.html : ''
    requestSafePreview([bodyHtml, signatureHtml].filter(Boolean).join('\n'))
  }

  const requestAiSuggestion = async () => {
    setAiLoading(true)
    setRequestError('')
    const result = await requestApi<{ suggestion?: { subject?: string; body?: string } }>('/ai/suggest', {
      method: 'POST',
      body: JSON.stringify({ category: aiCategory }),
    })
    setAiLoading(false)
    if (result.error || !result.data?.suggestion || typeof result.data.suggestion.subject !== 'string' || typeof result.data.suggestion.body !== 'string') {
      setError(result.error || 'The suggestion response was incomplete.')
      return
    }
    const { subject: suggestedSubject, body: suggestedBody } = result.data.suggestion
    setSubject(suggestedSubject)
    setPlainText(suggestedBody)
    setHtml(`<p>${escapeHtml(suggestedBody).replace(/\r?\n/g, '<br>')}</p>`)
    setNotice('Suggestion added to the draft for your review. Nothing was sent.')
    requestCompositionPreview(`<p>${escapeHtml(suggestedBody).replace(/\r?\n/g, '<br>')}</p>`)
  }

  const buildInput = (): MessageInput | null => {
    const recipients = recipientsFromInput(to)
    if (!subject.trim() || !html.trim() || recipients.length === 0) {
      setError('Add a subject, message body, and at least one recipient before saving.')
      return null
    }
    const modeError = deliveryModeError(deliveryMode, cc, bcc)
    if (modeError) {
      setError(modeError)
      return null
    }
    const variablesByRecipient = personalizationRows.reduce<Record<string, Record<string, string>>>((groups, row) => {
      if (row.recipientEmail.trim() && row.variable.trim()) {
        groups[row.recipientEmail.trim()] = {
          ...(groups[row.recipientEmail.trim()] || {}),
          [row.variable.trim()]: row.value,
        }
      }
      return groups
    }, {})
    return {
      subject: subject.trim(),
      html,
      ...(plainText.trim() ? { text_body: plainText.trim() } : {}),
      to: recipients,
      cc: recipientsFromInput(cc),
      bcc: recipientsFromInput(bcc),
      deliveryMode,
      ...(effectiveFromIdentityId ? { fromIdentityId: effectiveFromIdentityId } : {}),
      ...(signatureId ? { signatureId } : {}),
      ...(templateId ? { templateId } : {}),
      personalization: deliveryMode === 'private_bulk' && personalization
        ? Object.entries(variablesByRecipient).map(([recipientEmail, variables]) => ({ recipientEmail, variables }))
        : [],
    }
  }

  const uploadPendingFiles = async (messageId: string) => {
    if (attachmentUploadUncertain) {
      setError('Refresh the draft attachment list and verify the previous upload before continuing.')
      return false
    }
    if (!pendingFiles.length) return true
    setUploadingFile(true)
    for (const file of [...pendingFiles]) {
      const form = new FormData()
      form.append('file', file)
      const result = await requestApi<{ attachment?: AttachmentRecord }>(`/messages/${encodeURIComponent(messageId)}/attachments`, {
        method: 'POST',
        body: form,
      })
      if (result.error || !result.data?.attachment) {
        setUploadingFile(false)
        if (result.error?.startsWith('The request could not be confirmed')) {
          setAttachmentUploadUncertain(true)
          setError(`The upload result for ${file.name} is uncertain. Refresh and verify saved attachments before retrying or sending.`)
        } else {
          setError(result.error || `Could not upload ${file.name}. The draft was saved; upload the remaining files before sending.`)
        }
        return false
      }
      setUploadedFiles((items) => [...items, result.data!.attachment!])
      setPendingFiles((items) => items.filter((pending) => pending !== file))
    }
    setUploadingFile(false)
    return true
  }

  const refreshDraftAttachments = async () => {
    if (!editingId) return
    const previousIds = new Set(uploadedFiles.map((attachment) => attachment.id))
    const result = await requestApi<{ attachments?: AttachmentRecord[] }>(`/messages/${encodeURIComponent(editingId)}`)
    if (result.error || !Array.isArray(result.data?.attachments)) {
      setError(result.error || 'Could not refresh attachment records.')
      return
    }
    const attachments = result.data.attachments
    const newlyAttached = attachments.filter((attachment) => !previousIds.has(attachment.id))
    setUploadedFiles(attachments)
    setSelectedAttachments(attachments)
    setPendingFiles((files) => {
      const remaining = [...files]
      for (const attachment of newlyAttached) {
        const index = remaining.findIndex((file) => file.name === attachment.file_name && file.size === attachment.file_size)
        if (index >= 0) remaining.splice(index, 1)
      }
      return remaining
    })
    setAttachmentUploadUncertain(false)
    setNotice('Attachment records refreshed. Review the list before continuing.')
  }

  const persistDraft = async () => {
    const input = buildInput()
    if (!input) return null
    setIsWorking(true)
    setRequestError('')
    const requestBody = JSON.stringify(input)
    if (!editingId && (!draftRequestKey.current || draftRequestKey.current.body !== requestBody)) {
      draftRequestKey.current = { key: crypto.randomUUID(), body: requestBody }
    }
    const result = await requestApi<{ message?: unknown }>(
      editingId ? `/messages/${encodeURIComponent(editingId)}` : '/messages',
      {
        method: editingId ? 'PATCH' : 'POST',
        body: requestBody,
        ...(!editingId && draftRequestKey.current ? { headers: { 'Idempotency-Key': draftRequestKey.current.key } } : {}),
      },
    )
    setIsWorking(false)
    const savedMessage = asMessageRecord(result.data?.message)
    if (result.error || !savedMessage) {
      setError(result.error || 'The server did not return a saved message. Check History before trying again.')
      return null
    }
    setEditingId(savedMessage.id)
    setSelectedMessage(savedMessage)
    draftRequestKey.current = null
    if (!(await uploadPendingFiles(savedMessage.id))) return null
    return savedMessage
  }

  const generateLetter = async () => {
    if (!editingId || !letterTitle.trim() || !letterBody.trim() || attachmentUploadUncertain) return
    setIsWorking(true)
    setRequestError('')
    const result = await requestApi<{ attachment?: AttachmentRecord }>('/letters', {
      method: 'POST',
      body: JSON.stringify({ messageId: editingId, title: letterTitle, body: letterBody }),
    })
    setIsWorking(false)
    if (result.error || !result.data?.attachment?.id) {
      setAttachmentUploadUncertain(true)
      setError(`${result.error || 'PDF creation could not be confirmed.'} Check saved attachments before trying again.`)
      return
    }
    setUploadedFiles((files) => [...files, result.data!.attachment!])
    setNotice('PDF letter attached to the draft. Nothing was sent.')
  }

  const saveDraft = async () => {
    const saved = await persistDraft()
    if (!saved) return
    setNotice('Draft saved. Nothing has been sent.')
    setActiveSection('history')
  }

  const beginSend = async () => {
    if (!effectiveFromIdentityId) {
      setError('Select a verified sender before sending. Add the preferred identity under Senders after verifying its domain in Resend.')
      return
    }
    const saved = await persistDraft()
    if (!saved) return
    setSelectedMessage(saved)
    setDecisionAuthorized(false)
    setContentAccurate(false)
    setSensitiveConfirmed(false)
    setConfirmAction('send')
  }

  const beginSchedule = async () => {
    if (!effectiveFromIdentityId) {
      setError('Select a verified sender before scheduling. Add the preferred identity under Senders after verifying its domain in Resend.')
      return
    }
    const saved = await persistDraft()
    if (!saved) return
    setSelectedMessage(saved)
    setDecisionAuthorized(false)
    setContentAccurate(false)
    setSensitiveConfirmed(false)
    setScheduleAt('')
    setScheduleError('')
    setScheduleMin(minimumScheduleLocal(Date.now()))
    setConfirmAction('schedule')
  }

  const openDraft = async (item: MessageRecord) => {
    setIsWorking(true)
    const result = await requestApi<{ message?: unknown; deliveries?: unknown[]; attachments?: AttachmentRecord[] }>(`/messages/${encodeURIComponent(item.id)}`)
    setIsWorking(false)
    const record = asMessageRecord(result.data?.message)
    if (result.error || !record) {
      setError(result.error || 'Could not load this message.')
      return
    }
    setLetterTitle('')
    setLetterBody('')
    setSelectedMessage(record)
    setSubject(String(record.subject || ''))
    setHtml(String(record.html || ''))
    setPlainText(String(record.text_body || ''))
    setTo(Array.isArray(record.to_recipients) ? record.to_recipients.map((recipient) => recipient.email).filter(Boolean).join('\n') : '')
    setCc(Array.isArray(record.cc_recipients) ? record.cc_recipients.map((recipient) => recipient.email).filter(Boolean).join('\n') : '')
    setBcc(Array.isArray(record.bcc_recipients) ? record.bcc_recipients.map((recipient) => recipient.email).filter(Boolean).join('\n') : '')
    setDeliveryMode(record.delivery_mode === 'private_bulk' ? 'private_bulk' : 'standard')
    setFromIdentityId(String(record.from_identity_id || ''))
    setSignatureId(String(record.signature_id || ''))
    setTemplateId(String(record.template_id || ''))
    const personalizationValues = Array.isArray(record.personalization) ? record.personalization.flatMap(({ recipientEmail, variables }) => Object.entries(variables).map(([variable, value]) => ({ recipientEmail, variable, value }))) : []
    setPersonalization(personalizationValues.length > 0)
    setPersonalizationRows(personalizationValues.length ? personalizationValues : [{ recipientEmail: '', variable: '', value: '' }])
    setSensitive(true)
    setPendingFiles([])
    const attachments = Array.isArray(result.data?.attachments) ? result.data.attachments : []
    setUploadedFiles(attachments)
    setAttachmentUploadUncertain(false)
    setSelectedAttachments(attachments)
    setSelectedDeliveries(Array.isArray(result.data?.deliveries) ? result.data.deliveries.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object') : [])
    setEditingId(record.id)
    setActiveSection('compose')
    requestCompositionPreview(String(record.html || ''), String(record.signature_id || ''))
  }

  const viewMessage = async (item: MessageRecord) => {
    if (item.status === 'draft') {
      await openDraft(item)
      return
    }
    setRequestError('')
    setIsWorking(true)
    const result = await requestApi<{ message?: unknown; deliveries?: unknown[]; attachments?: AttachmentRecord[] }>(`/messages/${encodeURIComponent(item.id)}`)
    setIsWorking(false)
    const record = asMessageRecord(result.data?.message)
    if (result.error || !record) {
      setError(result.error || 'Could not load message details.')
      return
    }
    setSelectedMessage(record)
    setSelectedDeliveries(Array.isArray(result.data?.deliveries) ? result.data.deliveries.map((delivery) => delivery && typeof delivery === 'object' && !Array.isArray(delivery) ? delivery as Record<string, unknown> : {}) : [])
    setSelectedAttachments(Array.isArray(result.data?.attachments) ? result.data.attachments : [])
    setShowDetails(true)
  }

  const beginRetry = async () => {
    if (!selectedMessage) return
    setRequestError('')
    setIsWorking(true)
    const result = await requestApi<{ message?: unknown; deliveries?: unknown[]; attachments?: AttachmentRecord[] }>(`/messages/${encodeURIComponent(selectedMessage.id)}`)
    setIsWorking(false)
    const record = asMessageRecord(result.data?.message)
    if (result.error || !record || !Array.isArray(result.data?.deliveries)) {
      setError(result.error || 'Could not verify the current delivery state.')
      return
    }
    const deliveries = result.data.deliveries.map((delivery) => delivery && typeof delivery === 'object' && !Array.isArray(delivery) ? delivery as Record<string, unknown> : {})
    setSelectedMessage(record)
    setSelectedDeliveries(deliveries)
    setSelectedAttachments(Array.isArray(result.data.attachments) ? result.data.attachments : [])
    if (!canRetryFailedMessage(record.status, deliveries)) {
      setError('Delivery state changed or is not eligible for retry. Review the current delivery records.')
      return
    }
    setDecisionAuthorized(false)
    setContentAccurate(false)
    setSensitive(true)
    setSensitiveConfirmed(false)
    setShowDetails(false)
    setConfirmAction('retry')
  }

  const beginReschedule = async (item: MessageRecord) => {
    setIsWorking(true)
    const result = await requestApi<{ message?: unknown; deliveries?: unknown[]; attachments?: AttachmentRecord[] }>(`/messages/${encodeURIComponent(item.id)}`)
    setIsWorking(false)
    const record = asMessageRecord(result.data?.message)
    if (result.error || !record) {
      setError(result.error || 'Could not load this message for rescheduling.')
      return
    }
    setSelectedMessage(record)
    setSelectedDeliveries(Array.isArray(result.data?.deliveries) ? result.data.deliveries.filter((delivery): delivery is Record<string, unknown> => !!delivery && typeof delivery === 'object') : [])
    setSelectedAttachments(Array.isArray(result.data?.attachments) ? result.data.attachments : [])
    setScheduleAt('')
    setScheduleError('')
    setScheduleMin(minimumScheduleLocal(Date.now()))
    setDecisionAuthorized(false)
    setContentAccurate(false)
    setSensitive(true)
    setSensitiveConfirmed(false)
    setConfirmAction('reschedule')
  }

  const confirmedAction = async () => {
    if (!selectedMessage || !confirmAction) return
    if (!decisionAuthorized || !contentAccurate) return
    const isScheduleAction = confirmAction === 'schedule' || confirmAction === 'reschedule'
    if (confirmAction === 'retry' && !canRetryFailedMessage(selectedMessage.status, selectedDeliveries)) {
      setError('Delivery state is not eligible for retry. Reload the message details.')
      return
    }
    if (isScheduleAction && !scheduleAt) {
      setScheduleError('Choose a date and time before scheduling.')
      return
    }
    if (isScheduleAction && !isValidScheduleTime(scheduleAt, Date.now())) {
      setScheduleMin(minimumScheduleLocal(Date.now()))
      setScheduleError('Choose a valid time at least one minute from now.')
      return
    }

    setIsWorking(true)
    setRequestError('')
    const scheduledAtIso = isScheduleAction ? new Date(scheduleAt).toISOString() : undefined
    const confirmationResult = await requestApi<{
      confirmation?: {
        id?: string
        expiresAt?: string
        actionData?: { scheduledAt?: string }
      }
    }>(
      `/messages/${encodeURIComponent(selectedMessage.id)}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify({
          action: confirmAction,
          ...(scheduledAtIso ? { scheduledAt: scheduledAtIso } : {}),
          decisionAuthorized: true,
          contentAccurate: true,
        }),
      },
    )
    if (confirmationResult.error || !confirmationResult.data?.confirmation?.id) {
      setIsWorking(false)
      setError(confirmationResult.error || 'The server did not issue a confirmation token. No action was made.')
      return
    }
    const normalizedScheduledAt = confirmationResult.data.confirmation.actionData?.scheduledAt
    if (isScheduleAction && !normalizedScheduledAt) {
      setIsWorking(false)
      setError('The server did not return the confirmed schedule time. No schedule action was made.')
      return
    }

    let path = `/messages/${encodeURIComponent(selectedMessage.id)}/${confirmAction}`
    if (confirmAction === 'send') {
      path = `/messages/${encodeURIComponent(selectedMessage.id)}/send`
    }
    const body: Record<string, unknown> = {
      confirmationId: confirmationResult.data.confirmation.id,
      ...(isScheduleAction ? { scheduledAt: normalizedScheduledAt } : {}),
    }
    const result = await requestApi<{ message?: unknown }>(path, {
      method: 'POST',
      body: JSON.stringify(body),
    })
    setIsWorking(false)
    if (result.error) {
      setConfirmAction(null)
      setShowDetails(false)
      await loadHistory(historyCursor, historyStatus)
      setError(`${result.error} The one-use confirmation token will not be reused. Check History and audit records before taking another action${confirmAction === 'send' || confirmAction === 'retry' ? '; if the provider result is ambiguous, investigate manually and do not retry' : ''}.`)
      return
    }
    const updated = asMessageRecord(result.data?.message)
    if (!updated) {
      setConfirmAction(null)
      await loadHistory(historyCursor, historyStatus)
      setError('The action response was incomplete. Check History and audit records before taking another action; do not reuse the confirmation.')
      return
    }
    setConfirmAction(null)
    setDecisionAuthorized(false)
    setContentAccurate(false)
    if (updated?.status === 'unknown') {
      setNotice('')
    } else if ((confirmAction === 'send' || confirmAction === 'retry') && updated?.status === 'queued') {
      setNotice(confirmAction === 'retry' ? 'Failed deliveries queued for retry. Provider acceptance and delivery are separate status updates.' : 'Message queued for delivery processing. Provider acceptance and delivery will appear as separate status updates.')
    } else if (updated?.status === 'accepted') {
      setNotice('Provider accepted the message. This does not confirm delivery; wait for webhook-confirmed status.')
    } else {
      setNotice(confirmAction === 'retry' ? 'Retry request completed. Review History for the current delivery state.' : confirmAction === 'send' ? 'Send request completed. Delivery status will update only after provider confirmation.' : 'Schedule saved.')
    }
    await loadHistory(historyCursor, historyStatus)
    if (updated) setSelectedMessage(updated)
    if (confirmAction !== 'retry') clearComposer()
    setActiveSection('history')
    if (updated?.status === 'unknown') {
      setError('The provider result is unknown. Do not retry. Investigate the message in History; idempotency protection may expire after 24 hours.')
    }
  }

  const loadContacts = async (cursor: string | null = null, source = contactSource) => {
    setContactsLoading(true)
    setContactsError('')
    const params = new URLSearchParams({ limit: '25' })
    if (cursor) params.set('cursor', cursor)
    if (source) params.set('source', source)
    const result = await requestApi<{ items?: ContactRecord[]; nextCursor?: string | null }>(`/contacts?${params.toString()}`)
    if (result.error) {
      setContactsError(result.error)
    } else {
      const items = Array.isArray(result.data?.items) ? result.data.items : []
      setContacts((current) => cursor ? [...current, ...items] : items)
      setContactsCursor(typeof result.data?.nextCursor === 'string' ? result.data.nextCursor : null)
    }
    setContactsLoading(false)
  }

  const chooseContact = (contact: ContactRecord) => {
    const formatted = contact.name ? `${contact.name} <${contact.email}>` : contact.email
    setTo((current) => {
      const currentRecipients = recipientsFromInput(current)
      if (currentRecipients.some((recipient) => recipient.email.toLowerCase() === contact.email.toLowerCase())) return current
      return [...currentRecipients.map((recipient) => recipient.name ? `${recipient.name} <${recipient.email}>` : recipient.email), formatted].join('\n')
    })
  }

  const saveManualContact = async () => {
    if (!contactDraft.email.trim()) return
    setSavingContact(true)
    setContactsError('')
    const result = await requestApi<{ contact?: ContactRecord }>('/contacts', {
      method: 'POST',
      body: JSON.stringify({
        email: contactDraft.email.trim(),
        ...(contactDraft.name.trim() ? { name: contactDraft.name.trim() } : {}),
        source: 'manual',
      }),
    })
    setSavingContact(false)
    if (result.error || !result.data?.contact) {
      setContactsError(result.error || 'The contact could not be saved.')
      return
    }
    const savedContact = result.data.contact
    setContacts([savedContact])
    setContactDraft({ name: '', email: '' })
    setContactSource('manual')
    setNotice('Manual contact saved.')
    setContactFormOpen(false)
    void loadContacts(null, 'manual')
  }

  const downloadAttachment = async (messageId: string, attachment: AttachmentRecord) => {
    const { data: { session }, error } = await supabase.auth.getSession()
    if (error || !session?.access_token) {
      setError('Your admin session has expired. Sign in again before downloading attachments.')
      return
    }
    try {
      const response = await fetch(`${API_ROOT}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachment.id)}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        const message = (payload as { error?: { message?: string } } | null)?.error?.message
        setError(message || `Attachment download failed (${response.status}).`)
        return
      }
      const url = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = attachment.file_name
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setError('Could not download the attachment.')
    }
  }

  const deleteAttachment = async (messageId: string, attachmentId: string) => {
    const result = await requestApi(`/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`, { method: 'DELETE' })
    if (result.error) {
      setError(result.error)
      return
    }
    setUploadedFiles((items) => items.filter((item) => item.id !== attachmentId))
    setSelectedAttachments((items) => items.filter((item) => item.id !== attachmentId))
  }

  const exportHistory = async () => {
    const { data: { session }, error } = await supabase.auth.getSession()
    if (error || !session?.access_token) {
      setError('Your admin session has expired. Sign in again before exporting.')
      return
    }
    setIsWorking(true)
    try {
      const response = await fetch(`${API_ROOT}/exports/messages.csv`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        const message = (payload as { error?: { message?: string } } | null)?.error?.message
        setError(message || `Export request failed (${response.status}).`)
        return
      }
      const url = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'corporate-mail-messages.csv'
      anchor.click()
      URL.revokeObjectURL(url)
    } catch {
      setError('Could not download the export. No changes were made.')
    } finally {
      setIsWorking(false)
    }
  }

  const updateMessageAction = async (item: MessageRecord, action: 'cancel' | 'delete') => {
    const prompt = action === 'cancel'
      ? 'Cancel this scheduled message?'
      : 'Delete this draft permanently?'
    if (!window.confirm(prompt)) return
    setItemBusy(item.id)
    setRequestError('')
    const result = await requestApi(action === 'cancel'
      ? `/messages/${encodeURIComponent(item.id)}/cancel`
      : `/messages/${encodeURIComponent(item.id)}`, { method: action === 'cancel' ? 'POST' : 'DELETE' })
    setItemBusy(null)
    if (result.error) {
      setError(result.error)
      return
    }
    setNotice(action === 'cancel' ? 'Scheduled message cancelled.' : 'Draft deleted.')
    await loadHistory(historyCursor, historyStatus)
  }

  const filteredMessages = useMemo(() => {
    const query = historySearch.trim().toLowerCase()
    return query ? messages.filter((item) => item.subject.toLowerCase().includes(query)) : messages
  }, [historySearch, messages])

  const createResource = async (type: 'template' | 'identity' | 'signature') => {
    setIsWorking(true)
    setResourceError('')
    const path = type === 'template' ? '/templates' : type === 'identity' ? '/identities' : '/signatures'
    const body = type === 'template' ? templateDraft : type === 'identity' ? identityDraft : signatureDraft
    const editId = type === 'template' ? editingTemplateId : type === 'identity' ? editingIdentityId : editingSignatureId
    const editPath = type === 'template' ? `/templates/${encodeURIComponent(editId || '')}` : type === 'identity' ? `/identities/${encodeURIComponent(editId || '')}` : `/signatures/${encodeURIComponent(editId || '')}`
    const requestBody = type === 'identity'
      ? editId
        ? { name: identityDraft.name.trim() }
        : { email: identityDraft.email, ...(identityDraft.name.trim() ? { name: identityDraft.name.trim() } : {}) }
      : body
    const result = await requestApi(editId ? editPath : path, { method: editId ? 'PATCH' : 'POST', body: JSON.stringify(requestBody) })
    setIsWorking(false)
    if (result.error) {
      setResourceError(result.error)
      return
    }
    setTemplateDraft({ name: '', subject: '', html: '', text_body: '', sensitive: true })
    setIdentityDraft({ name: 'Brandnest', email: 'noreply@brandnest.in' })
    setSignatureDraft({ name: '', html: '', text_body: '' })
    setEditingTemplateId(null)
    setEditingIdentityId(null)
    setEditingSignatureId(null)
    setNotice(`${editId ? 'Changes to ' : ''}${type === 'identity' ? 'sender identity' : type} saved.`)
    if (activeSection === 'senders') void loadSignatures()
    else void loadResources(activeSection)
  }

  const manageResource = async (
    section: 'templates' | 'identities' | 'signatures',
    item: Record<string, unknown>,
    action: 'archive' | 'duplicate' | 'delete' | 'edit',
  ) => {
    const id = typeof item.id === 'string' ? item.id : ''
    if (!id) return
    if (action === 'edit') {
      if (section === 'templates') {
        setTemplateDraft({ name: String(item.name || ''), subject: String(item.subject || ''), html: String(item.html || ''), text_body: String(item.text_body || ''), sensitive: item.sensitive !== false })
        setEditingTemplateId(id)
      } else if (section === 'identities') {
        setIdentityDraft({ name: String(item.name || ''), email: String(item.email || '') })
        setEditingIdentityId(id)
      } else {
        setSignatureDraft({ name: String(item.name || ''), html: String(item.html || ''), text_body: String(item.text_body || '') })
        setEditingSignatureId(id)
      }
      return
    }
    if (action === 'delete' && !window.confirm('Delete this item? This cannot be undone.')) return
    if (action === 'archive' && section !== 'templates') return
    setItemBusy(id)
    const path = section === 'templates' ? `/templates/${encodeURIComponent(id)}` : section === 'identities' ? `/identities/${encodeURIComponent(id)}` : `/signatures/${encodeURIComponent(id)}`
    let method = action === 'duplicate' ? 'POST' : action === 'delete' ? 'DELETE' : 'PATCH'
    let finalPath = action === 'duplicate' ? `${path}/duplicate` : path
    const body = action === 'archive'
      ? JSON.stringify({ archived: true })
      : action === 'duplicate'
        ? JSON.stringify({ name: `${String(item.name || 'Template')} copy` })
        : undefined
    const result = await requestApi(finalPath, { method, ...(body ? { body } : {}) })
    setItemBusy(null)
    if (result.error) {
      setResourceError(result.error)
      return
    }
    setNotice(action === 'archive' ? 'Template archived.' : action === 'duplicate' ? 'Template duplicated.' : 'Item deleted.')
    if (section === 'templates') void loadResources('templates')
    else void loadSignatures()
  }

  const visibleCount = messages.length
  const modalOpen = showContacts || showDetails || !!confirmAction

  if (checkingAuth) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#090a0b] text-white">
        <div className="flex items-center gap-3 text-sm text-white/70"><LoaderCircle className="animate-spin text-red-300" size={18} /> Verifying administrator access…</div>
      </main>
    )
  }

  if (!authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#090a0b] px-5 text-white">
        <div className="max-w-md rounded-xl border border-red-400/20 bg-red-950/20 p-6 text-center">
          <ShieldAlert className="mx-auto text-red-300" size={24} />
          <h1 className="mt-3 text-lg font-semibold text-white">Admin access required</h1>
          <p className="mt-2 text-sm text-white/75">{authError || 'Your account does not have access to this workspace.'}</p>
          <Link href="/login" className="mt-5 inline-flex rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-white hover:bg-red-400">Sign in</Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#090a0b] text-white">
      <header inert={modalOpen} className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090a0b]/95 backdrop-blur-xl">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/admin" aria-label="Back to admin dashboard" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-white/70 hover:bg-white/[0.06] hover:text-white">
              <ArrowLeft size={17} />
            </Link>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-300">
              <Mail size={18} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[10px] font-bold uppercase tracking-[0.2em] text-red-300/80">Brandnest · Admin</p>
              <h1 className="truncate text-[15px] font-semibold leading-5 text-white">Corporate Mail</h1>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden items-center gap-1.5 rounded-md border border-emerald-300/15 bg-emerald-300/[0.07] px-2.5 py-1.5 text-[11px] font-medium text-emerald-200/80 sm:inline-flex">
              <ShieldCheck size={13} /> Admin workspace
            </span>
            <button type="button" onClick={async () => { await supabase.auth.signOut(); router.replace('/login') }} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-white/70 hover:bg-white/[0.06] hover:text-white">Sign out</button>
          </div>
        </div>
      </header>

      <div inert={modalOpen} className="mx-auto grid max-w-[1440px] gap-5 px-4 py-5 sm:px-7 sm:py-7 lg:grid-cols-[228px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-[92px] lg:h-[calc(100vh-116px)]">
          <div className="mb-4 hidden px-3 lg:block">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/75">Workspace</p>
          </div>
          <nav aria-label="Corporate mail sections" className="flex gap-1.5 overflow-x-auto pb-2 lg:block lg:space-y-1 lg:overflow-visible lg:pb-0">
            {sections.map(({ id, label, description, icon: Icon }) => (
              <button
                type="button"
                key={id}
                onClick={() => {
                  setRequestError('')
                  setNotice('')
                  setActiveSection(id)
                }}
                aria-current={activeSection === id ? 'page' : undefined}
                className={`group flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 lg:w-full ${activeSection === id ? 'bg-red-500/[0.12] text-white ring-1 ring-red-400/20' : 'text-white/75 hover:bg-white/[0.045] hover:text-white/85'}`}
              >
                <Icon size={17} className={activeSection === id ? 'text-red-300' : 'text-white/75 group-hover:text-white/70'} />
                <span>
                  <span className="block whitespace-nowrap text-[13px] font-medium">{label}</span>
                  <span className="hidden text-[11px] text-white/75 lg:block">{description}</span>
                </span>
                {id === 'history' && messages.some((item) => item.status === 'unknown') ? <span className="ml-auto hidden h-1.5 w-1.5 rounded-full bg-red-300 lg:block" /> : null}
              </button>
            ))}
          </nav>
          <div className="mt-8 hidden rounded-lg border border-white/[0.08] bg-white/[0.025] p-3.5 lg:block">
            <p className="flex items-center gap-2 text-xs font-semibold text-white/70"><ShieldCheck size={14} className="text-emerald-300" /> Controlled sending</p>
            <p className="mt-2 text-[11px] leading-5 text-white/70">Manual messages require confirmation. Contact acknowledgements send automatically only when an admin enables the automation.</p>
          </div>
        </aside>

        <section className="min-w-0">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.08] pb-5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-red-300/80">{sections.find((section) => section.id === activeSection)?.label}</p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white sm:text-[28px]">{activeSection === 'compose' ? 'Compose a message' : sections.find((section) => section.id === activeSection)?.label}</h2>
              <p className="mt-1 text-sm text-white/75">
                {activeSection === 'compose' ? 'Prepare a message for review, scheduling, or sending.' :
                  activeSection === 'history' ? 'Review drafts, scheduled messages, and verified delivery states.' :
                    activeSection === 'templates' ? 'Manage reusable content without changing prior communications.' :
                      activeSection === 'groups' ? 'Create and maintain reusable custom recipient lists.' :
                      activeSection === 'senders' ? 'Use verified sender identities and maintain approved signatures.' :
                        activeSection === 'automations' ? 'Control acknowledgements for public contact form submissions.' :
                        activeSection === 'analytics' ? 'Provider acceptance and verified delivery are reported separately.' :
                          'Trace administrative communication activity.'}
              </p>
            </div>
            {activeSection === 'history' ? (
              <button type="button" onClick={() => void loadHistory(historyCursor, historyStatus)} disabled={historyLoading} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-white/75 hover:bg-white/[0.05] disabled:opacity-50">
                <RefreshCw size={14} className={historyLoading ? 'animate-spin' : ''} /> Refresh
              </button>
            ) : null}
          </div>

          {(notice || requestError) ? (
            <div className={`mb-5 flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${requestError ? 'border-red-300/20 bg-red-500/[0.08] text-red-100' : 'border-emerald-300/15 bg-emerald-300/[0.06] text-emerald-100'}`} role={requestError ? 'alert' : 'status'}>
              {requestError ? <AlertCircle className="mt-0.5 shrink-0" size={16} /> : <CheckCircle2 className="mt-0.5 shrink-0" size={16} />}
              <span className="flex-1">{requestError || notice}</span>
              <IconButton label="Dismiss message" onClick={() => { setNotice(''); setRequestError('') }}><X size={15} /></IconButton>
            </div>
          ) : null}

          {activeSection === 'compose' ? (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
              <section className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0e0f11]">
                <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3.5 sm:px-5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md bg-red-400/10 text-red-300"><FileText size={14} /></span>
                    <div><p className="text-sm font-semibold text-white">{editingId ? 'Edit draft' : 'New message'}</p><p className="text-[11px] text-white/70">Drafts are private to authorized admins</p></div>
                  </div>
                  {editingId ? <span className="rounded border border-white/10 px-2 py-1 text-[10px] font-medium text-white/70">DRAFT</span> : null}
                </div>

                <div className="space-y-5 p-4 sm:p-5">
                  {resourceError ? <p className="rounded-md border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-xs text-amber-100/75">{resourceError} You can still enter recipient addresses manually.</p> : null}
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <FormLabel htmlFor="mail-template">Use a template</FormLabel>
                      <select id="mail-template" value={templateId} onChange={(event) => {
                        const value = event.target.value
                        setTemplateId(value)
                        const template = composeTemplates.find((item) => item.id === value)
                        if (template) {
                          const templateHtml = String(template.html || '')
                          const brandedHtml = brandnestHtmlForBody(templateHtml)
                          setSubject(String(template.subject || ''))
                          setHtml(brandedHtml)
                          setPlainText(brandnestTextForBody(String(template.text_body || textFromHtml(templateHtml))))
                          setSensitive(template.sensitive !== false)
                          requestCompositionPreview(brandedHtml)
                        } else {
                          setSensitive(false)
                        }
                      }} className="w-full rounded-lg border border-white/10 bg-[#111214] px-3 py-3 text-sm text-white/75 outline-none focus:border-red-400/60">
                        <option value="">No template</option>
                        {composeTemplates.map((template, index) => <option key={String(template.id || index)} value={String(template.id || '')}>{String(template.name || 'Untitled template')}</option>)}
                      </select>
                      <button type="button" onClick={() => {
                        if ((html.trim() || plainText.trim()) && !window.confirm('Replace the current message body with the Brandnest design?')) return
                        setTemplateId('')
                        setHtml(brandnestCorporateHtml)
                        setPlainText(brandnestCorporateText)
                        requestCompositionPreview(brandnestCorporateHtml)
                      }} className="mt-2 text-left text-xs font-semibold text-red-300 hover:text-red-200">
                        Use Brandnest design
                      </button>
                    </div>
                    <div>
                      <FormLabel htmlFor="mail-sender">Verified sender</FormLabel>
                      <select id="mail-sender" value={effectiveFromIdentityId} onChange={(event) => setFromIdentityId(event.target.value)} className="w-full rounded-lg border border-white/10 bg-[#111214] px-3 py-3 text-sm text-white/75 outline-none focus:border-red-400/60">
                        <option value="">Select a verified sender</option>
                        {senderIdentities.filter((identity) => !!identity.verified_at).map((identity, index) => <option key={String(identity.id || index)} value={String(identity.id || '')}>{String(identity.name || identity.email || 'Verified identity')} · {String(identity.email || '')}</option>)}
                      </select>
                      <p className="mt-1.5 text-[11px] leading-5 text-white/75">Preferred: Brandnest &lt;noreply@brandnest.in&gt;. Reply-to: info@brandnest.in. {defaultIdentityId ? 'The preferred identity is selected by default.' : 'One-time setup: verify brandnest.in in Resend, then add this identity under Senders.'}</p>
                    </div>
                    <div>
                      <FormLabel htmlFor="mail-signature">Signature</FormLabel>
                      <select id="mail-signature" value={signatureId} onChange={(event) => { setSignatureId(event.target.value); requestCompositionPreview(html, event.target.value) }} className="w-full rounded-lg border border-white/10 bg-[#111214] px-3 py-3 text-sm text-white/75 outline-none focus:border-red-400/60">
                        <option value="">No signature</option>
                        {signatures.map((signature, index) => <option key={String(signature.id || index)} value={String(signature.id || '')}>{String(signature.name || 'Untitled signature')}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-col gap-3 rounded-lg border border-sky-300/10 bg-sky-300/[0.035] p-3.5 sm:flex-row sm:items-end sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-sky-100/85">Optional AI draft assist</p>
                      <p className="mt-1 text-[11px] leading-5 text-sky-100/70">Only the selected fixed style category is sent. Message content, recipients, and private information are never included.</p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <select aria-label="AI writing style" value={aiCategory} onChange={(event) => setAiCategory(event.target.value as typeof aiCategory)} className="rounded-lg border border-white/10 bg-[#111214] px-3 py-2.5 text-xs text-white/75 outline-none focus:border-sky-300/40">
                        <option value="professional">Professional</option>
                        <option value="concise">Concise</option>
                        <option value="friendly">Friendly</option>
                        <option value="formal">Formal</option>
                      </select>
                      <button type="button" onClick={() => void requestAiSuggestion()} disabled={aiLoading} className="inline-flex items-center gap-2 rounded-lg border border-sky-300/20 bg-sky-300/[0.08] px-3 py-2.5 text-xs font-semibold text-sky-100 hover:bg-sky-300/[0.13] disabled:opacity-45">
                        {aiLoading ? <LoaderCircle size={13} className="animate-spin" /> : <FileText size={13} />} Suggest
                      </button>
                    </div>
                  </div>
                  <fieldset className="rounded-lg border border-white/[0.08] p-3.5">
                    <legend className="px-1 text-xs font-semibold uppercase tracking-[0.12em] text-white/75">Delivery mode</legend>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex cursor-pointer items-start gap-2 text-xs leading-5 text-white/75"><input type="radio" name="delivery-mode" checked={deliveryMode === 'standard'} onChange={() => { setDeliveryMode('standard'); setPersonalization(false) }} className="mt-1 accent-red-500" /><span><strong className="text-white/85">Standard</strong> · sends one group message with normal To, CC and BCC headers. To and CC addresses are visible to recipients; personalization is unavailable.</span></label>
                      <label className="flex cursor-pointer items-start gap-2 text-xs leading-5 text-white/75"><input type="radio" name="delivery-mode" checked={deliveryMode === 'private_bulk'} onChange={() => setDeliveryMode('private_bulk')} className="mt-1 accent-red-500" /><span><strong className="text-white/85">Private bulk</strong> · sends individually to each To address without sharing recipient addresses. Supports personalization; CC and BCC are not supported.</span></label>
                    </div>
                    <p className="mt-3 text-[11px] text-white/70">Replies go to info@brandnest.in. Standard delivery counts as one group request in analytics.</p>
                  </fieldset>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="To" id="mail-to" value={to} onChange={setTo} placeholder="name@example.com, or one address per line" required hint={deliveryMode === 'standard' ? 'To and CC addresses are visible to recipients.' : 'Each To address receives an individual message.'} />
                    <Field label="Subject" id="mail-subject" value={subject} onChange={setSubject} placeholder="A clear subject line" required />
                  </div>
                  <div className="-mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-white/75">Internal or external addresses are accepted. Use <span className="font-mono">Name &lt;email&gt;</span> to retain a display name.</p>
                    <button type="button" onClick={() => { setShowContacts(true); setContacts([]); setContactSource(''); setContactSearch(''); void loadContacts(null, '') }} className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white/75 hover:bg-white/[0.05] hover:text-white"><Users size={13} /> Browse contacts</button>
                  </div>
                  <div className="rounded-lg border border-white/[0.07] p-3.5">
                    <FormLabel htmlFor="compose-group">Add saved group to To</FormLabel>
                    <div className="flex flex-wrap gap-2">
                      <select id="compose-group" value={selectedGroupId} onChange={(event) => setSelectedGroupId(event.target.value)} disabled={groupsLoading || !!groupsError} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#111214] px-3 py-2.5 text-xs text-white/75 disabled:opacity-45">
                        <option value="">{groupsLoading ? 'Loading groups…' : 'Select a saved group'}</option>
                        {groups.map((group) => <option key={group.id} value={group.id}>{group.name} · {group.recipients.length} recipients</option>)}
                      </select>
                      <button type="button" disabled={!selectedGroupId || groupsLoading || !!groupsError} onClick={() => {
                        const group = groups.find((item) => item.id === selectedGroupId)
                        if (!group) { setError('This group is no longer available. Refresh the groups list.'); return }
                        const merged = appendGroupRecipients(to, cc, bcc, group.recipients)
                        setTo(merged.value)
                        setRequestError('')
                        setNotice(merged.added ? `Added ${merged.added} recipient${merged.added === 1 ? '' : 's'} from ${group.name}; addresses already in To, CC or BCC were skipped.` : 'No new recipients added; the group addresses are already present.')
                      }} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-white/75 hover:bg-white/[0.05] disabled:opacity-45">Add group</button>
                      <button type="button" onClick={() => setActiveSection('groups')} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/70 hover:bg-white/[0.05]">Manage groups</button>
                    </div>
                    <p className="mt-2 text-[11px] leading-5 text-white/70">Adds a snapshot to To; existing manual addresses remain unchanged. Duplicates across To, CC and BCC are skipped.</p>
                    {groupsError ? <p role="alert" className="mt-2 text-xs text-red-200">{groupsError} <button type="button" onClick={() => void loadGroups()} className="underline">Retry loading</button></p> : null}
                  </div>
                  <details className="group rounded-lg border border-white/[0.07] bg-black/10">
                    <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-3 text-xs font-medium text-white/75 outline-none focus-visible:ring-2 focus-visible:ring-red-400">
                      <span className="flex items-center gap-2"><Users size={14} /> CC &amp; BCC recipients</span>
                      <ChevronDown size={14} className="transition group-open:rotate-180" />
                    </summary>
                    <div className="grid gap-4 border-t border-white/[0.06] p-3.5 sm:grid-cols-2">
                      <Field label="CC" id="mail-cc" value={cc} onChange={setCc} placeholder="Optional copy recipients" />
                      <Field label="BCC" id="mail-bcc" value={bcc} onChange={setBcc} placeholder="Optional private copy recipients" />
                      {(cc || bcc) ? <p className="sm:col-span-2 -mt-2 flex items-start gap-2 text-xs text-amber-100/70"><ShieldAlert size={14} className="mt-0.5 shrink-0" /> {deliveryMode === 'private_bulk' ? 'Remove CC and BCC before saving a private bulk message.' : 'To and CC addresses are visible to recipients; BCC addresses are hidden.'}</p> : null}
                    </div>
                  </details>

                  <div>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <FormLabel htmlFor="mail-html">Message body · HTML</FormLabel>
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-white/75">
                        <input type="checkbox" checked={personalization} disabled={deliveryMode !== 'private_bulk'} onChange={(event) => setPersonalization(event.target.checked)} className="h-3.5 w-3.5 accent-red-500 focus-visible:ring-2 focus-visible:ring-red-400" />
                        Personalize per recipient {deliveryMode !== 'private_bulk' ? '(private bulk only)' : ''}
                      </label>
                    </div>
                    <textarea
                      id="mail-html"
                      value={html}
                      onChange={(event) => { setHtml(event.target.value); requestCompositionPreview(event.target.value) }}
                      rows={11}
                      placeholder="<p>Hello,</p>&#10;<p>Your message goes here.</p>"
                      className="w-full resize-y rounded-lg border border-white/10 bg-[#111214] px-3.5 py-3 font-mono text-[12px] leading-6 text-white/85 outline-none placeholder:text-white/70 focus:border-red-400/60 focus:ring-2 focus:ring-red-500/15"
                    />
                    <p className="mt-1.5 text-xs text-white/75">The safe preview shows the Brandnest logo; other remote images are hidden for privacy. If sanitization is unavailable, the panel falls back to safe text.</p>
                  </div>
                  <div>
                    <FormLabel htmlFor="mail-text">Plain-text alternative <span className="normal-case tracking-normal text-white/75">(optional)</span></FormLabel>
                    <textarea id="mail-text" value={plainText} onChange={(event) => setPlainText(event.target.value)} rows={4} placeholder="A readable plain-text version of your message" className="w-full resize-y rounded-lg border border-white/10 bg-[#111214] px-3.5 py-3 text-sm leading-6 text-white/85 outline-none placeholder:text-white/70 focus:border-red-400/60 focus:ring-2 focus:ring-red-500/15" />
                  </div>

                  {personalization ? (
                    <div className="rounded-lg border border-sky-300/15 bg-sky-300/[0.045] p-3.5">
                      <p className="flex items-center gap-2 text-xs font-semibold text-sky-100"><Users size={14} /> Per-recipient personalization</p>
                      <p className="mt-1 text-xs leading-5 text-sky-100/55">Assign message variables to each recipient. These values are used only for message personalization.</p>
                      <div className="mt-3 space-y-2">
                        {personalizationRows.map((row, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1.2fr_0.8fr_1fr_auto]">
                          <input aria-label="Personalization recipient email" type="email" placeholder="recipient@example.com" value={row.recipientEmail} onChange={(event) => setPersonalizationRows((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, recipientEmail: event.target.value } : item))} className="min-w-0 rounded-md border border-white/10 bg-[#111214] px-2.5 py-2 text-xs text-white outline-none placeholder:text-white/70 focus:border-sky-300/40" />
                          <input aria-label="Variable name" placeholder="first_name" value={row.variable} onChange={(event) => setPersonalizationRows((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, variable: event.target.value } : item))} className="min-w-0 rounded-md border border-white/10 bg-[#111214] px-2.5 py-2 font-mono text-xs text-white outline-none placeholder:text-white/70 focus:border-sky-300/40" />
                          <input aria-label="Variable value" placeholder="Value" value={row.value} onChange={(event) => setPersonalizationRows((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, value: event.target.value } : item))} className="min-w-0 rounded-md border border-white/10 bg-[#111214] px-2.5 py-2 text-xs text-white outline-none placeholder:text-white/70 focus:border-sky-300/40" />
                          <IconButton label="Remove personalization row" onClick={() => setPersonalizationRows((rows) => rows.length > 1 ? rows.filter((_, rowIndex) => rowIndex !== index) : [{ recipientEmail: '', variable: '', value: '' }])}><X size={13} /></IconButton>
                        </div>)}
                        <button type="button" onClick={() => setPersonalizationRows((rows) => [...rows, { recipientEmail: '', variable: '', value: '' }])} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-sky-100/75 hover:bg-sky-100/[0.06]"><Plus size={13} /> Add variable</button>
                      </div>
                    </div>
                  ) : null}
                  <div className="rounded-lg border border-white/[0.07] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div><p className="text-xs font-semibold text-white/75">Attachments</p><p className="mt-1 text-[11px] text-white/75">The server enforces allowed file types and size.</p></div>
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-white/10 px-3 py-2 text-xs font-medium text-white/70 hover:bg-white/[0.05]"><Plus size={13} /> Add files<input type="file" multiple className="sr-only" onChange={(event) => { setPendingFiles((files) => [...files, ...Array.from(event.target.files || [])]); event.currentTarget.value = '' }} /></label>
                    </div>
                    {pendingFiles.length || uploadedFiles.length ? <ul className="mt-3 divide-y divide-white/[0.06]">
                      {pendingFiles.map((file, index) => <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2 py-2 text-xs text-white/70"><span className="min-w-0 truncate">{file.name} <span className="text-white/75">· {bytesLabel(file.size)} · waiting for draft save</span></span><IconButton label={`Remove ${file.name}`} onClick={() => setPendingFiles((files) => files.filter((_, fileIndex) => fileIndex !== index))}><X size={13} /></IconButton></li>)}
                      {uploadedFiles.map((file) => <li key={file.id} className="flex items-center justify-between gap-2 py-2 text-xs text-white/70"><span className="min-w-0 truncate">{file.file_name} <span className="text-emerald-100/50">· {bytesLabel(file.file_size)} · attached</span></span><div className="flex gap-1"><IconButton label={`Download ${file.file_name}`} disabled={!editingId} onClick={() => { if (editingId) void downloadAttachment(editingId, file) }}><ArrowDown size={13} /></IconButton><IconButton label={`Delete ${file.file_name}`} disabled={!editingId} onClick={() => { if (editingId) void deleteAttachment(editingId, file.id) }}><Trash2 size={13} /></IconButton></div></li>)}
                    </ul> : null}
                    {attachmentUploadUncertain ? <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300/20 bg-amber-300/[0.05] p-2.5 text-[11px] leading-5 text-amber-100/75"><span>Upload result could not be confirmed. Verify saved attachment records before retrying.</span><button type="button" onClick={() => void refreshDraftAttachments()} disabled={!editingId} className="rounded border border-amber-200/20 px-2.5 py-1.5 font-semibold hover:bg-amber-100/[0.06] disabled:opacity-40">Check saved attachments</button></div> : null}
                    {uploadingFile ? <p className="mt-2 text-[11px] text-sky-100/65">Uploading attachments…</p> : null}
                  </div>
                  <details className="group rounded-lg border border-white/[0.07] bg-black/10">
                    <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-3 text-xs font-medium text-white/75"><span className="flex items-center gap-2"><FileText size={14} /> Generate a PDF letter</span><ChevronDown size={14} className="transition group-open:rotate-180" /></summary>
                    <div className="space-y-3 border-t border-white/[0.06] p-3.5">
                      <p className="text-xs leading-5 text-white/75">Save and reopen a draft first. Generate attaches a PDF privately to that draft; it does not send mail. The PDF font supports Western Latin characters only.</p>
                      <div><FormLabel htmlFor="letter-title">Letter title</FormLabel><input id="letter-title" value={letterTitle} onChange={(event) => setLetterTitle(event.target.value)} maxLength={160} className="w-full rounded-lg border border-white/10 bg-[#111214] px-3 py-2.5 text-sm text-white/80" /></div>
                      <div><FormLabel htmlFor="letter-body">Letter body</FormLabel><textarea id="letter-body" value={letterBody} onChange={(event) => setLetterBody(event.target.value)} maxLength={30000} rows={6} className="w-full rounded-lg border border-white/10 bg-[#111214] px-3 py-2.5 text-sm text-white/80" /></div>
                      <p className="text-[11px] text-white/75">Maximum 5 MiB per generated PDF; draft attachment limits still apply.</p>
                      <button type="button" onClick={() => void generateLetter()} disabled={!editingId || !letterTitle.trim() || !letterBody.trim() || isWorking || attachmentUploadUncertain} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-white/75 hover:bg-white/[0.05] disabled:opacity-45">Generate PDF</button>
                    </div>
                  </details>

                  <div className="flex flex-col-reverse justify-between gap-3 border-t border-white/[0.07] pt-4 sm:flex-row sm:items-center">
                    <label className="flex max-w-md cursor-pointer items-start gap-2.5 text-xs leading-5 text-white/75">
                      <input type="checkbox" checked={sensitive} onChange={(event) => setSensitive(event.target.checked)} className="mt-0.5 h-3.5 w-3.5 accent-red-500 focus-visible:ring-2 focus-visible:ring-red-400" />
                      <span><span className="font-medium text-white/75">Contains sensitive information.</span> I understand extra confirmation is required before sending.</span>
                    </label>
                    <div className="flex flex-wrap gap-2 sm:justify-end">
                      <button type="button" onClick={clearComposer} disabled={isWorking} className="rounded-lg px-3.5 py-2.5 text-xs font-semibold text-white/75 hover:bg-white/[0.05] hover:text-white">Clear</button>
                      <button type="button" onClick={() => void saveDraft()} disabled={isWorking} className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.035] px-3.5 py-2.5 text-xs font-semibold text-white/80 hover:bg-white/[0.08] disabled:opacity-50">
                        {isWorking ? <LoaderCircle size={14} className="animate-spin" /> : <Archive size={14} />} Save draft
                      </button>
                      <button type="button" onClick={() => void beginSchedule()} disabled={isWorking || uploadingFile || attachmentUploadUncertain} className="inline-flex items-center gap-2 rounded-lg border border-amber-300/20 bg-amber-300/[0.08] px-3.5 py-2.5 text-xs font-semibold text-amber-100 hover:bg-amber-300/[0.13] disabled:cursor-not-allowed disabled:opacity-45">
                        <Clock3 size={14} /> Schedule
                      </button>
                      <button type="button" onClick={() => void beginSend()} disabled={isWorking || uploadingFile || attachmentUploadUncertain} className="inline-flex items-center gap-2 rounded-lg bg-red-500 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_6px_20px_rgba(220,38,38,0.2)] hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-45">
                        {isWorking ? <LoaderCircle size={14} className="animate-spin" /> : <Send size={14} />} Review &amp; send
                      </button>
                    </div>
                  </div>
                  {sensitive ? <p className="-mt-3 text-right text-[11px] text-amber-100/65">Sensitive content flagged; you will be asked to reconfirm this in the send or schedule dialog.</p> : null}
                </div>
              </section>

              <aside className="space-y-4">
                <section className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0e0f11]">
                  <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
                    <p className="text-xs font-semibold text-white/80">Live preview</p>
                    <span className="rounded border border-white/[0.08] px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-white/75">{safePreviewHtml ? 'SANITIZED' : 'SAFE TEXT'}</span>
                  </div>
                  <div className="p-4">
                    <p className="text-[10px] uppercase tracking-[0.14em] text-white/75">Subject</p>
                    <p className="mt-1 break-words text-sm font-semibold text-white">{subject || 'Your subject will appear here'}</p>
                    <div className="my-4 border-t border-white/[0.07]" />
                    <p className="mb-2 text-[10px] uppercase tracking-[0.14em] text-white/75">Message</p>
                    {previewError ? <p className="mb-2 text-[11px] leading-5 text-amber-100/65">{previewError} Showing safe text only.</p> : null}
                    {safePreviewHtml ? (
                      <iframe
                        title="Sanitized message preview"
                        sandbox=""
                        referrerPolicy="no-referrer"
                        srcDoc={`<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-src 'none';"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="font:14px/1.6 system-ui,sans-serif;color:#232323;margin:16px">${safePreviewHtml}</body></html>`}
                        className="h-72 w-full rounded-md border border-white/[0.06] bg-white"
                      />
                    ) : (
                      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words font-sans text-xs leading-6 text-white/75">{[plainText || (html ? textFromHtml(html) : 'Your message preview appears here as plain text.'), typeof signatures.find((signature) => signature.id === signatureId)?.text_body === 'string' ? String(signatures.find((signature) => signature.id === signatureId)?.text_body) : ''].filter(Boolean).join('\n\n')}</pre>
                    )}
                  </div>
                </section>
                <section className="rounded-xl border border-white/[0.09] bg-[#0e0f11] p-4">
                  <p className="text-xs font-semibold text-white/80">Before you send</p>
                  <ul className="mt-3 space-y-3 text-xs leading-5 text-white/75">
                    <li className="flex gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-300/70" /> Confirm every recipient and the final content.</li>
                    <li className="flex gap-2"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-300/70" /> Delivery is only confirmed by a provider webhook.</li>
                    <li className="flex gap-2"><AlertCircle size={14} className="mt-0.5 shrink-0 text-amber-200/70" /> An unknown result must be investigated, never retried automatically.</li>
                  </ul>
                </section>
              </aside>
            </div>
          ) : null}

          {activeSection === 'history' ? (
            <section className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0e0f11]">
              <div className="flex flex-col gap-3 border-b border-white/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div><h3 className="text-sm font-semibold text-white">Message history</h3><p className="mt-1 text-xs text-white/70">Recipient details are not shown in this list.</p></div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void exportHistory()} disabled={isWorking} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-white/75 hover:bg-white/[0.05] disabled:opacity-40"><ArrowDown size={14} /> Export CSV</button>
                  <div className="relative min-w-[160px] flex-1 sm:flex-none">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/75" />
                    <input type="search" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Search subject" className="w-full rounded-lg border border-white/10 bg-[#111214] py-2 pl-9 pr-3 text-xs text-white outline-none placeholder:text-white/70 focus:border-red-400/50 sm:w-44" />
                  </div>
                  <select value={historyStatus} onChange={(event) => { setPreviousCursors([]); setHistoryCursor(null); setHistoryStatus(event.target.value) }} aria-label="Filter by status" className="rounded-lg border border-white/10 bg-[#111214] px-3 py-2 text-xs text-white/70 outline-none focus:border-red-400/50">
                    <option value="">All statuses</option>
                    {Object.entries(statusPresentation).map(([value, presentation]) => <option key={value} value={value}>{presentation.label}</option>)}
                  </select>
                </div>
              </div>
              {historyLoading ? <LoadingPanel label="Loading message history" /> : historyError ? <ResourceError message={historyError} onRetry={() => void loadHistory(historyCursor, historyStatus)} /> : filteredMessages.length === 0 ? (
                <EmptyPanel icon={Inbox} title="No messages here yet" description={historySearch ? 'Try another subject, or clear the search.' : 'Drafts, schedules, and message status updates will appear here.'} action={!historySearch ? <button type="button" onClick={() => setActiveSection('compose')} className="inline-flex items-center gap-2 rounded-lg bg-red-500 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-red-400"><Plus size={14} /> Compose a message</button> : undefined} />
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {filteredMessages.map((item) => (
                    <article key={item.id} className={`flex flex-col gap-3 px-4 py-4 transition hover:bg-white/[0.02] sm:flex-row sm:items-center sm:justify-between sm:px-5 ${item.status === 'unknown' ? 'bg-red-500/[0.035]' : ''}`}>
                      <button type="button" onClick={() => void viewMessage(item)} className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="truncate text-sm font-medium text-white/90">{item.subject || '(No subject)'}</span>
                          {statusBadge(item.status)}
                        </div>
                        <p className="mt-1.5 text-[11px] text-white/70">Updated {formatDate(item.updated_at || item.created_at, true)}{item.scheduled_at ? ` · Scheduled ${formatDate(item.scheduled_at, true)}` : ''}</p>
                      </button>
                      {item.status === 'unknown' ? <p className="max-w-md text-xs leading-5 text-red-100/70">Manual investigation required. Do not retry this message; provider status may be ambiguous.</p> : null}
                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.status === 'draft' ? (
                          <>
                            <button type="button" onClick={() => void openDraft(item)} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-white/75 hover:bg-white/[0.05]">Edit</button>
                            <IconButton label="Delete draft" disabled={itemBusy === item.id} onClick={() => void updateMessageAction(item, 'delete')}><Trash2 size={15} /></IconButton>
                          </>
                        ) : null}
                        {item.status === 'scheduled' ? <button type="button" disabled={isWorking} onClick={() => void beginReschedule(item)} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-white/75 hover:bg-white/[0.05] disabled:opacity-45">Reschedule</button> : null}
                        {item.status === 'scheduled' ? <IconButton label="Cancel scheduled message" disabled={itemBusy === item.id} onClick={() => void updateMessageAction(item, 'cancel')}><X size={15} /></IconButton> : null}
                        {item.status === 'failed' ? <button type="button" disabled={isWorking} onClick={() => void viewMessage(item)} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-white/75 hover:bg-white/[0.05] disabled:opacity-45">Review failure</button> : null}
                      </div>
                    </article>
                  ))}
                </div>
              )}
              <footer className="flex items-center justify-between border-t border-white/[0.07] px-4 py-3 text-[11px] text-white/70 sm:px-5">
                <span>{visibleCount} item{visibleCount === 1 ? '' : 's'} on this page</span>
                <div className="flex items-center gap-2">
                  <button type="button" aria-label="Previous page" disabled={!previousCursors.length || historyLoading} onClick={() => { const prior = previousCursors[previousCursors.length - 1] ?? null; setPreviousCursors((items) => items.slice(0, -1)); setHistoryCursor(prior) }} className="rounded-md border border-white/10 p-1.5 text-white/75 hover:bg-white/[0.06] disabled:opacity-30"><ChevronLeft size={15} /></button>
                  <button type="button" aria-label="Next page" disabled={!nextCursor || historyLoading} onClick={() => { setPreviousCursors((items) => [...items, historyCursor]); setHistoryCursor(nextCursor) }} className="rounded-md border border-white/10 p-1.5 text-white/75 hover:bg-white/[0.06] disabled:opacity-30"><ChevronRight size={15} /></button>
                </div>
              </footer>
            </section>
          ) : null}

          {activeSection === 'templates' ? (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
              <section className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0e0f11]">
                <div className="border-b border-white/[0.07] px-4 py-3.5 sm:px-5"><h3 className="text-sm font-semibold text-white">Saved templates</h3><p className="mt-1 text-xs text-white/70">Reuse approved content; review recipient details before sending.</p></div>
                {resourceError ? <ResourceError message={resourceError} onRetry={() => void loadResources('templates')} /> : resourceLoading ? <LoadingPanel label="Loading templates" /> : resourceItems.length === 0 ? <EmptyPanel icon={FileText} title="No templates yet" description="Create a reusable message template using the form." /> : (
                  <div className="divide-y divide-white/[0.06]">
                    {resourceItems.map((item, index) => {
                      const id = typeof item.id === 'string' ? item.id : `template-${index}`
                      return <article key={id} className="flex items-start justify-between gap-3 px-4 py-4 sm:px-5">
                        <div className="min-w-0"><p className="truncate text-sm font-medium text-white/90">{String(item.name || 'Untitled template')}</p><p className="mt-1 truncate text-xs text-white/75">{String(item.subject || 'No subject')}</p>{item.is_builtin === true ? <span className="mr-2 mt-2 inline-flex rounded border border-white/10 px-2 py-0.5 text-[10px] text-white/75">Built-in · archive instead of delete</span> : null}{item.archived === true ? <span className="mt-2 inline-flex rounded border border-white/10 px-2 py-0.5 text-[10px] text-white/75">Archived</span> : null}</div>
                        <div className="flex shrink-0 gap-1.5">
                          <IconButton label="Edit template" disabled={itemBusy === id} onClick={() => void manageResource('templates', item, 'edit')}><FileText size={14} /></IconButton>
                          <IconButton label="Duplicate template" disabled={itemBusy === id} onClick={() => void manageResource('templates', item, 'duplicate')}><Copy size={14} /></IconButton>
                          {item.archived !== true ? <IconButton label="Archive template" disabled={itemBusy === id} onClick={() => void manageResource('templates', item, 'archive')}><Archive size={14} /></IconButton> : null}
                          {item.is_builtin !== true ? <IconButton label="Delete template" disabled={itemBusy === id} onClick={() => void manageResource('templates', item, 'delete')}><Trash2 size={14} /></IconButton> : null}
                        </div>
                      </article>
                    })}
                  </div>
                )}
              </section>
              <section className="rounded-xl border border-white/[0.09] bg-[#0e0f11] p-4 sm:p-5">
                <h3 className="text-sm font-semibold text-white">{editingTemplateId ? 'Edit template' : 'New template'}</h3>
                <p className="mt-1 text-xs leading-5 text-white/70">Templates do not send mail by themselves.</p>
                <div className="mt-4 space-y-4">
                  <Field label="Template name" id="template-name" value={templateDraft.name} onChange={(name) => setTemplateDraft((current) => ({ ...current, name }))} placeholder="Welcome note" required />
                  <Field label="Default subject" id="template-subject" value={templateDraft.subject} onChange={(subject) => setTemplateDraft((current) => ({ ...current, subject }))} placeholder="Your subject" required />
                  <div><FormLabel htmlFor="template-html">HTML content</FormLabel><textarea id="template-html" value={templateDraft.html} onChange={(event) => setTemplateDraft((current) => ({ ...current, html: event.target.value }))} rows={7} className="w-full rounded-lg border border-white/10 bg-[#111214] p-3 font-mono text-xs leading-5 text-white/80 outline-none focus:border-red-400/60" placeholder="<p>Message body</p>" /></div>
                  <div><FormLabel htmlFor="template-text">Plain text <span className="normal-case tracking-normal text-white/75">(optional)</span></FormLabel><textarea id="template-text" value={templateDraft.text_body} onChange={(event) => setTemplateDraft((current) => ({ ...current, text_body: event.target.value }))} rows={3} className="w-full rounded-lg border border-white/10 bg-[#111214] p-3 text-xs leading-5 text-white/80 outline-none focus:border-red-400/60" /></div>
                  <label className="flex items-start gap-2.5 text-xs leading-5 text-white/75"><input type="checkbox" checked={templateDraft.sensitive} onChange={(event) => setTemplateDraft((current) => ({ ...current, sensitive: event.target.checked }))} className="mt-0.5 h-3.5 w-3.5 accent-red-500" /><span>Mark this template sensitive by default. A separate high-assurance confirmation is required before sending.</span></label>
                  <button type="button" onClick={() => void createResource('template')} disabled={isWorking || !templateDraft.name || !templateDraft.subject || !templateDraft.html} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-45"><Plus size={14} /> {editingTemplateId ? 'Update template' : 'Save template'}</button>
                  {editingTemplateId ? <button type="button" onClick={() => { setEditingTemplateId(null);                   setTemplateDraft({ name: '', subject: '', html: '', text_body: '', sensitive: true }) }} className="w-full rounded-lg px-3 py-2 text-xs text-white/75 hover:bg-white/[0.04]">Cancel editing</button> : null}
                </div>
              </section>
            </div>
          ) : null}

          {activeSection === 'groups' ? (
            <div className="grid gap-5 xl:grid-cols-2">
              <section className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0e0f11]">
                <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4"><div><h3 className="text-sm font-semibold text-white">Saved groups</h3><p className="mt-1 text-xs text-white/70">Up to 200 most recently updated groups. Changes do not alter existing messages.</p></div><button type="button" onClick={() => void loadGroups()} disabled={groupsLoading || groupSaving} className="text-xs text-white/75 hover:text-white disabled:opacity-45">Refresh</button></div>
                {groupsLoading ? <LoadingPanel label="Loading recipient groups" /> : groups.length ? <div className="divide-y divide-white/[0.06]">{groups.map((group) => (
                  <article key={group.id} className="flex items-start justify-between gap-3 px-5 py-4">
                    <div className="min-w-0"><p className="break-words text-sm font-medium text-white/85">{group.name}</p><p className="mt-1 text-xs text-white/70">{group.recipients.length} recipient{group.recipients.length === 1 ? '' : 's'}</p><p className="mt-2 break-all text-xs leading-5 text-white/75">{group.recipients.map((recipient) => recipient.email).join(', ')}</p></div>
                    <div className="flex shrink-0 gap-1"><IconButton label={`Edit ${group.name}`} disabled={groupSaving} onClick={() => { setEditingGroupId(group.id); setGroupName(group.name); setGroupRecipients(group.recipients.map((recipient) => ({ ...recipient }))); setGroupsError('') }}><FileText size={14} /></IconButton><IconButton label={`Delete ${group.name}`} disabled={groupSaving} onClick={() => void deleteGroup(group)}><Trash2 size={14} /></IconButton></div>
                  </article>
                ))}</div> : !groupsError ? <EmptyPanel icon={Users} title="No saved groups yet" description="Create a custom list to reuse in the composer." /> : null}
              </section>
              <section className="rounded-xl border border-white/[0.09] bg-[#0e0f11] p-5">
                <h3 className="text-sm font-semibold text-white">{editingGroupId ? 'Edit group' : 'Create group'}</h3>
                <p className="mt-1 text-xs leading-5 text-white/70">Up to 100 unique addresses per group. Saving a group never sends email.</p>
                <div className="mt-4 space-y-4">
                  <Field label="Group name" id="group-name" value={groupName} onChange={setGroupName} placeholder="e.g. Operations team" required />
                  <div className="space-y-3"><p className="text-xs font-semibold text-white/75">Recipients</p>
                    {groupRecipients.map((recipient, index) => <div key={index} className="grid items-end gap-2 rounded-lg border border-white/[0.06] p-3 sm:grid-cols-[1fr_1.2fr_auto]">
                      <Field label="Name (optional)" id={`group-recipient-name-${index}`} value={recipient.name || ''} onChange={(name) => setGroupRecipients((rows) => rows.map((row, i) => i === index ? { ...row, name } : row))} />
                      <Field label="Email" id={`group-recipient-email-${index}`} value={recipient.email} onChange={(email) => setGroupRecipients((rows) => rows.map((row, i) => i === index ? { ...row, email } : row))} type="email" required />
                      <IconButton label={`Remove recipient ${index + 1}`} disabled={groupSaving} onClick={() => setGroupRecipients((rows) => rows.length === 1 ? [{ email: '', name: '' }] : rows.filter((_, i) => i !== index))}><X size={14} /></IconButton>
                    </div>)}
                    <button type="button" disabled={groupRecipients.length >= 100 || groupSaving} onClick={() => setGroupRecipients((rows) => [...rows, { email: '', name: '' }])} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-white/75 hover:bg-white/[0.05] disabled:opacity-45"><Plus size={13} /> Add recipient</button>
                  </div>
                  {groupsError ? <p role="alert" className="rounded-lg border border-red-300/20 bg-red-500/[0.08] p-3 text-xs leading-5 text-red-100">{groupsError}</p> : null}
                  <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void saveGroup()} disabled={groupSaving} className="rounded-lg bg-red-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-45">{groupSaving ? 'Saving…' : editingGroupId ? 'Update group' : 'Save group'}</button>{editingGroupId ? <button type="button" disabled={groupSaving} onClick={() => { setEditingGroupId(null); setGroupName(''); setGroupRecipients([{ email: '', name: '' }]); setGroupsError('') }} className="rounded-lg px-3 py-2 text-xs text-white/75 hover:bg-white/[0.04]">Cancel editing</button> : null}</div>
                </div>
              </section>
            </div>
          ) : null}

          {activeSection === 'automations' ? (
            <div className="grid gap-5 xl:grid-cols-2">
              <section className="rounded-xl border border-white/[0.09] bg-[#0e0f11] p-5">
                <h3 className="text-sm font-semibold text-white">Contact form submitted</h3>
                <p className="mt-2 text-xs leading-5 text-white/75">Default off. When enabled, a public contact form submission queues one private acknowledgement to the submitter automatically, without individual send confirmation. Other forms do not trigger this rule.</p>
                {resourceError ? <div className="mt-4"><ResourceError message={resourceError} onRetry={() => void loadAutomation()} /></div> : resourceLoading || !automation ? <LoadingPanel label="Loading automation" /> : (
                  <div className="mt-5 space-y-4">
                    <p className="text-xs text-white/70">Current state: <strong className={automation.enabled ? 'text-emerald-200' : 'text-white/75'}>{automation.enabled ? 'Enabled' : 'Off'}</strong></p>
                    <div><FormLabel htmlFor="automation-template">Active non-sensitive template</FormLabel>
                      <select id="automation-template" value={automationTemplate} onChange={(event) => setAutomationTemplate(event.target.value)} className="w-full rounded-lg border border-white/10 bg-[#111214] px-3 py-3 text-sm text-white/75">
                        <option value="">Select a template</option>
                        {automationTemplate && !automationTemplates.some((item) => item.id === automationTemplate) ? <option value={automationTemplate}>Previously selected template unavailable</option> : null}
                        {automationTemplates.map((item) => <option key={String(item.id)} value={String(item.id)}>{String(item.name)}</option>)}
                      </select>
                    </div>
                    <div><FormLabel htmlFor="automation-sender">Verified sender</FormLabel>
                      <select id="automation-sender" value={automationSender} onChange={(event) => setAutomationSender(event.target.value)} className="w-full rounded-lg border border-white/10 bg-[#111214] px-3 py-3 text-sm text-white/75">
                        <option value="">Select a sender</option>
                        {automationSender && !senderIdentities.some((item) => item.id === automationSender && item.verified_at) ? <option value={automationSender}>Previously selected sender unavailable</option> : null}
                        {senderIdentities.filter((item) => !!item.verified_at).map((item) => <option key={String(item.id)} value={String(item.id)}>{String(item.name || item.email)} · {String(item.email)}</option>)}
                      </select>
                      <p className="mt-1.5 text-[11px] text-white/70">Resend domain verification is checked again when enabling. Replies go to info@brandnest.in.</p>
                    </div>
                    <label className="flex items-start gap-2.5 text-xs leading-5 text-white/70"><input type="checkbox" checked={automationEnabled} onChange={(event) => setAutomationEnabled(event.target.checked)} className="mt-0.5 h-4 w-4 accent-red-500" /><span>Enable automatic contact acknowledgements using the selected template and sender.</span></label>
                    <button type="button" onClick={() => void saveAutomation()} disabled={isWorking} className="rounded-lg bg-red-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-45">Save automation settings</button>
                  </div>
                )}
              </section>
              <section className="rounded-xl border border-white/[0.09] bg-[#0e0f11] p-5">
                <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-white">Recent automation runs</h3><button type="button" onClick={() => void loadAutomation()} disabled={resourceLoading} className="text-xs text-white/75 hover:text-white">Refresh</button></div>
                <p className="mt-1 text-xs leading-5 text-white/70">Queue states are not proof of delivery. Review message history for delivery status.</p>
                {resourceError ? null : resourceLoading ? <LoadingPanel label="Loading runs" /> : automationRuns.length ? <div className="mt-4 divide-y divide-white/[0.06]">{automationRuns.map((run, index) => <div key={String(run.id || index)} className="flex items-start justify-between gap-3 py-3 text-xs"><div><p className="text-white/75">{String(run.status || 'unknown')}</p><p className="mt-1 text-white/75">{formatDate(run.created_at, true)}</p>{run.error_code ? <p className="mt-1 text-amber-100/65">Error code: {String(run.error_code)}</p> : null}</div></div>)}</div> : <p className="mt-4 text-xs text-white/70">No automation runs yet.</p>}
              </section>
            </div>
          ) : null}

          {activeSection === 'senders' ? (
            <div className="grid gap-5 xl:grid-cols-2">
              <section className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0e0f11]">
                <div className="border-b border-white/[0.07] px-4 py-3.5 sm:px-5"><h3 className="text-sm font-semibold text-white">Sender identities</h3><p className="mt-1 text-xs leading-5 text-white/70">One-time setup: verify brandnest.in in Resend, then add Brandnest &lt;noreply@brandnest.in&gt; below. The server checks the domain with Resend before accepting it. Reply-to is info@brandnest.in.</p></div>
                {resourceError ? <ResourceError message={resourceError} onRetry={() => void loadSignatures()} /> : resourceLoading ? <LoadingPanel label="Loading identities and signatures" /> : (
                  <div className="divide-y divide-white/[0.06]">
                    {senderIdentities.length ? senderIdentities.map((item, index) => {
                      const id = typeof item.id === 'string' ? item.id : `identity-${index}`
                      return <div key={id} className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"><div><p className="text-sm font-medium text-white/85">{String(item.name || item.email)}</p><p className="mt-0.5 text-xs text-white/75">{String(item.email)}</p></div><div className="flex items-center gap-2">{item.verified_at ? <span className="rounded border border-emerald-300/20 bg-emerald-300/[0.07] px-2 py-1 text-[10px] font-semibold text-emerald-200">DOMAIN VERIFIED AT SETUP</span> : <span className="text-[10px] text-amber-200">NOT VERIFIED</span>}<IconButton label="Edit sender display name" onClick={() => manageResource('identities', item, 'edit')}><FileText size={13} /></IconButton><IconButton label="Delete sender identity" onClick={() => void manageResource('identities', item, 'delete')}><Trash2 size={13} /></IconButton></div></div>
                    }) : <EmptyPanel icon={Mail} title="No sender identities found" description="Add an address only if it can be verified by the mail provider." />}
                  </div>
                )}
                <div className="border-t border-white/[0.07] p-4 sm:px-5">
                  <p className="mb-3 text-xs font-semibold text-white/75">{editingIdentityId ? 'Update display name' : 'Request verified sender'}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Display name" id="identity-name" value={identityDraft.name} onChange={(name) => setIdentityDraft((current) => ({ ...current, name }))} placeholder="Brandnest" />
                    <Field label="Email address" id="identity-email" value={identityDraft.email} onChange={(email) => setIdentityDraft((current) => ({ ...current, email }))} placeholder="noreply@brandnest.in" type="email" disabled={!!editingIdentityId} />
                  </div>
                  <button type="button" onClick={() => void createResource('identity')} disabled={isWorking || (editingIdentityId ? !identityDraft.name.trim() : !identityDraft.email)} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-white/10 px-3.5 py-2.5 text-xs font-semibold text-white/75 hover:bg-white/[0.05] disabled:opacity-45"><Plus size={14} /> {editingIdentityId ? 'Save display name' : 'Add identity'}</button>
                  {editingIdentityId ? <button type="button" onClick={() => { setEditingIdentityId(null); setIdentityDraft({ name: 'Brandnest', email: 'noreply@brandnest.in' }) }} className="ml-2 rounded-lg px-3 py-2 text-xs text-white/75 hover:bg-white/[0.04]">Cancel</button> : null}
                </div>
              </section>
              <section className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0e0f11]">
                <div className="border-b border-white/[0.07] px-4 py-3.5 sm:px-5"><h3 className="text-sm font-semibold text-white">Signatures</h3><p className="mt-1 text-xs text-white/70">Manage reusable sign-offs for administrative mail.</p></div>
                {resourceError ? <ResourceError message={resourceError} onRetry={() => void loadSignatures()} /> : resourceLoading ? <LoadingPanel label="Loading signatures" /> : (
                  <div className="divide-y divide-white/[0.06]">
                    {signatures.length ? signatures.map((item, index) => <div key={String(item.id || index)} className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"><div className="min-w-0"><p className="text-sm font-medium text-white/85">{String(item.name || 'Untitled signature')}</p><pre className="mt-1 line-clamp-2 whitespace-pre-wrap font-sans text-xs text-white/70">{String(item.text_body || textFromHtml(String(item.html || '')))}</pre></div><div className="flex shrink-0 gap-1"><IconButton label="Edit signature" onClick={() => manageResource('signatures', item, 'edit')}><FileText size={13} /></IconButton><IconButton label="Delete signature" onClick={() => void manageResource('signatures', item, 'delete')}><Trash2 size={13} /></IconButton></div></div>) : <EmptyPanel icon={FileText} title="No signatures yet" description="Create a plain text or HTML signature below." />}
                  </div>
                )}
                <div className="border-t border-white/[0.07] p-4 sm:px-5">
                  <p className="mb-3 text-xs font-semibold text-white/75">{editingSignatureId ? 'Edit signature' : 'New signature'}</p>
                  <div className="space-y-3">
                    <Field label="Signature name" id="signature-name" value={signatureDraft.name} onChange={(name) => setSignatureDraft((current) => ({ ...current, name }))} placeholder="Brandnest team" />
                    <div><FormLabel htmlFor="signature-html">HTML signature</FormLabel><textarea id="signature-html" value={signatureDraft.html} onChange={(event) => setSignatureDraft((current) => ({ ...current, html: event.target.value }))} rows={3} className="w-full rounded-lg border border-white/10 bg-[#111214] p-3 font-mono text-xs leading-5 text-white/80 outline-none focus:border-red-400/60" /></div>
                    <div><FormLabel htmlFor="signature-text">Plain text signature</FormLabel><textarea id="signature-text" value={signatureDraft.text_body} onChange={(event) => setSignatureDraft((current) => ({ ...current, text_body: event.target.value }))} rows={3} className="w-full rounded-lg border border-white/10 bg-[#111214] p-3 text-xs leading-5 text-white/80 outline-none focus:border-red-400/60" /></div>
                    <button type="button" onClick={() => void createResource('signature')} disabled={isWorking || !signatureDraft.name || (!signatureDraft.html && !signatureDraft.text_body)} className="inline-flex items-center gap-2 rounded-lg bg-red-500 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-45"><Plus size={14} /> {editingSignatureId ? 'Update signature' : 'Save signature'}</button>
                    {editingSignatureId ? <button type="button" onClick={() => { setEditingSignatureId(null); setSignatureDraft({ name: '', html: '', text_body: '' }) }} className="ml-2 rounded-lg px-3 py-2 text-xs text-white/75 hover:bg-white/[0.04]">Cancel</button> : null}
                  </div>
                </div>
              </section>
            </div>
          ) : null}

          {activeSection === 'analytics' ? (
            <section className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0e0f11]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3.5 sm:px-5">
                <div><h3 className="text-sm font-semibold text-white">Delivery analytics</h3><p className="mt-1 text-xs text-white/70">Delivered means confirmed by a delivery webhook. Standard messages count as one group request; private bulk counts individual requests.</p></div>
                <div className="flex items-center gap-2"><label htmlFor="analytics-range" className="text-xs text-white/75">Period</label><select id="analytics-range" value={analyticsRange} onChange={(event) => setAnalyticsRange(event.target.value)} className="rounded-lg border border-white/10 bg-[#111214] px-3 py-2 text-xs text-white/70 outline-none focus:border-red-400/50"><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select><IconButton label="Refresh analytics" onClick={() => void loadAnalytics()} disabled={resourceLoading}><RefreshCw size={14} /></IconButton></div>
              </div>
              {resourceError ? <ResourceError message={resourceError} onRetry={() => void loadAnalytics()} /> : resourceLoading ? <LoadingPanel label="Loading analytics" /> : analytics ? <AnalyticsPanel data={analytics} /> : <EmptyPanel icon={BarChart3} title="Analytics unavailable" description="No analytics data was returned for this period." />}
            </section>
          ) : null}

          {activeSection === 'audit' ? (
            <section className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0e0f11]">
              <div className="border-b border-white/[0.07] px-4 py-3.5 sm:px-5"><h3 className="text-sm font-semibold text-white">Audit activity</h3><p className="mt-1 text-xs text-white/70">Recorded actions returned by the administrative audit log.</p></div>
              {resourceError ? <ResourceError message={resourceError} onRetry={() => void loadResources('audit')} /> : resourceLoading ? <LoadingPanel label="Loading audit events" /> : resourceItems.length === 0 ? <EmptyPanel icon={Activity} title="No audit events available" description="Administrative activity will appear here when recorded by the service." /> : (
                <div className="divide-y divide-white/[0.06]">
                  {resourceItems.map((item, index) => <article key={String(item.id || index)} className="grid gap-2 px-4 py-4 sm:grid-cols-[150px_minmax(0,1fr)] sm:px-5"><p className="text-[11px] text-white/70">{formatDate(item.happened_at, true)}</p><div><p className="text-sm font-medium text-white/80">{String(item.action || 'Administrative event')} · {String(item.entity || 'record')}</p><p className="mt-1 break-words text-xs leading-5 text-white/75">Actor {String(item.actor_id || 'system')} · record {String(item.entity_id || '—')}{item.metadata && typeof item.metadata === 'object' ? ` · ${JSON.stringify(item.metadata)}` : ''}</p></div></article>)}
                </div>
              )}
              <div className="flex justify-end border-t border-white/[0.07] px-4 py-3 sm:px-5"><button type="button" disabled={!resourceCursor || resourceLoading} onClick={() => void loadResources('audit', resourceCursor)} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-white/75 hover:bg-white/[0.05] disabled:opacity-35"><ArrowDown size={14} /> Load older activity</button></div>
            </section>
          ) : null}
        </section>
      </div>

      {showContacts ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowContacts(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="contacts-title" onKeyDown={(event) => { if (event.key === 'Escape') setShowContacts(false) }} className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-white/10 bg-[#111214] shadow-2xl">
            <header className="flex items-start justify-between border-b border-white/[0.08] px-5 py-4">
              <div><h3 id="contacts-title" className="text-base font-semibold text-white">Choose a saved contact</h3><p className="mt-1 text-xs text-white/75">Select any contact source; manual addresses remain supported.</p></div>
              <div className="flex items-center gap-2"><button type="button" onClick={() => setContactFormOpen((open) => !open)} className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white/75 hover:bg-white/[0.05]"><Plus size={12} /> Add contact</button>              <IconButton label="Close contacts" autoFocus onClick={() => setShowContacts(false)}><X size={15} /></IconButton></div>
            </header>
            {contactFormOpen ? <div className="grid gap-3 border-b border-white/[0.07] bg-white/[0.015] p-4 sm:grid-cols-[1fr_1.2fr_auto] sm:items-end">
              <Field label="Name" id="manual-contact-name" value={contactDraft.name} onChange={(name) => setContactDraft((current) => ({ ...current, name }))} placeholder="Optional" />
              <Field label="Email" id="manual-contact-email" value={contactDraft.email} onChange={(email) => setContactDraft((current) => ({ ...current, email }))} placeholder="person@example.com" type="email" required />
              <button type="button" onClick={() => void saveManualContact()} disabled={savingContact || !contactDraft.email.trim()} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-500 px-3 py-2.5 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-45">{savingContact ? <LoaderCircle size={13} className="animate-spin" /> : <CheckCircle2 size={13} />} Save</button>
            </div> : null}
            <div className="grid gap-3 border-b border-white/[0.07] p-4 sm:grid-cols-[1fr_1.2fr]">
              <select aria-label="Filter by contact source" value={contactSource} onChange={(event) => { const source = event.target.value; setContactSource(source); setContacts([]); setContactsCursor(null); void loadContacts(null, source) }} className="rounded-lg border border-white/10 bg-[#0b0c0d] px-3 py-2.5 text-xs text-white/75 outline-none focus:border-red-400/50">
                <option value="">All available sources</option>
                <option value="manual">Manual contacts</option>
                <option value="crm_clients">CRM clients</option>
                <option value="orders">Orders</option>
                <option value="hr_candidates">HR candidates</option>
                <option value="customer_messages">Customer messages</option>
              </select>
              <div className="relative"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/75" /><input value={contactSearch} onChange={(event) => setContactSearch(event.target.value)} placeholder="Search loaded contacts" className="w-full rounded-lg border border-white/10 bg-[#0b0c0d] py-2.5 pl-9 pr-3 text-xs text-white outline-none placeholder:text-white/70 focus:border-red-400/50" /></div>
            </div>
            <div className="min-h-48 flex-1 overflow-y-auto">
              {contactsLoading ? <LoadingPanel label="Loading contacts" /> : contactsError ? <ResourceError message={contactsError} onRetry={() => void loadContacts(null)} /> : contacts.filter((contact) => `${contact.name} ${contact.email}`.toLowerCase().includes(contactSearch.trim().toLowerCase())).length === 0 ? <EmptyPanel icon={Users} title="No matching contacts" description="Try another source or search term, or enter any valid address manually in the composer." /> : (
                <ul className="divide-y divide-white/[0.06]">
                  {contacts.filter((contact) => `${contact.name} ${contact.email}`.toLowerCase().includes(contactSearch.trim().toLowerCase())).map((contact) => <li key={contact.id} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.025]">
                    <div className="min-w-0"><p className="truncate text-sm font-medium text-white/85">{contact.name || 'Unnamed contact'}</p><p className="truncate text-xs text-white/75">{contact.email}</p><p className="mt-1 text-[10px] text-white/70">{contactSourceLabel(contact.source)}</p></div>
                    <button type="button" onClick={() => chooseContact(contact)} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white/70 hover:border-red-300/30 hover:bg-red-400/[0.06] hover:text-white"><Plus size={12} /> Add to To</button>
                  </li>)}
                </ul>
              )}
            </div>
            <footer className="flex items-center justify-between border-t border-white/[0.07] px-4 py-3">
              <span className="text-[11px] text-white/75">{contacts.length} contact{contacts.length === 1 ? '' : 's'} loaded</span>
              <button type="button" disabled={!contactsCursor || contactsLoading} onClick={() => void loadContacts(contactsCursor)} className="inline-flex items-center gap-2 rounded-md border border-white/10 px-3 py-2 text-xs text-white/75 hover:bg-white/[0.05] disabled:opacity-35"><ChevronDown size={13} /> Load more</button>
            </footer>
          </section>
        </div>
      ) : null}

      {showDetails && selectedMessage ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowDetails(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="message-details-title" onKeyDown={(event) => { if (event.key === 'Escape') setShowDetails(false) }} className="my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/10 bg-[#111214] shadow-2xl">
            <header className="flex items-start justify-between border-b border-white/[0.08] px-5 py-4">
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 id="message-details-title" className="text-base font-semibold text-white">Message details</h3>{statusBadge(selectedMessage.status)}</div><p className="mt-2 break-words text-sm text-white/75">{selectedMessage.subject}</p></div>
              <IconButton label="Close message details" autoFocus onClick={() => setShowDetails(false)}><X size={15} /></IconButton>
            </header>
            <div className="space-y-4 p-5">
              {requestError ? <p role="alert" className="rounded-lg border border-red-300/20 bg-red-500/[0.08] p-3 text-xs text-red-100">{requestError}</p> : null}
              <div className="grid gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-lg border border-white/[0.07] p-3"><p className="text-[10px] uppercase tracking-[0.13em] text-white/75">Created</p><p className="mt-1 text-white/75">{formatDate(selectedMessage.created_at, true)}</p></div>
                <div className="rounded-lg border border-white/[0.07] p-3"><p className="text-[10px] uppercase tracking-[0.13em] text-white/75">{selectedMessage.status === 'scheduled' ? 'Scheduled for' : 'Last updated'}</p><p className="mt-1 text-white/75">{formatDate(selectedMessage.scheduled_at || selectedMessage.updated_at, true)}</p></div>
              </div>
              {selectedMessage.status === 'accepted' ? <p className="rounded-lg border border-blue-300/15 bg-blue-300/[0.05] p-3 text-xs leading-5 text-blue-100/80">The mail provider accepted this message. Delivery is not confirmed until a delivery webhook updates the status.</p> : null}
              {selectedMessage.status === 'unknown' ? <p className="rounded-lg border border-red-300/20 bg-red-500/[0.07] p-3 text-xs leading-5 text-red-100">Provider result is ambiguous. Do not retry. Investigate delivery records and contact the provider if needed. Idempotency protection may expire after 24 hours.</p> : null}
              <div className="rounded-lg border border-white/[0.07]">
                <div className="grid grid-cols-[90px_minmax(0,1fr)] border-b border-white/[0.06] px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/75"><span>Kind</span><span>Address</span></div>
                {[...(selectedMessage.to_recipients || []).map((recipient) => ({ ...recipient, kind: 'To' })), ...(selectedMessage.cc_recipients || []).map((recipient) => ({ ...recipient, kind: 'CC' })), ...(selectedMessage.bcc_recipients || []).map((recipient) => ({ ...recipient, kind: 'BCC' }))].map((recipient, index) => <div key={`${recipient.kind}-${recipient.email}-${index}`} className="grid grid-cols-[90px_minmax(0,1fr)] border-b border-white/[0.05] px-3 py-2.5 last:border-0"><span className="text-xs text-white/70">{recipient.kind}</span><span className="break-all text-xs text-white/75">{recipient.name ? `${recipient.name} · ` : ''}{recipient.email}</span></div>)}
              </div>
              <div>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.13em] text-white/75">Delivery records</p>
                {selectedDeliveries.length ? <div className="space-y-2">{selectedDeliveries.map((delivery, index) => {
                  const recipient = delivery.recipient && typeof delivery.recipient === 'object' ? delivery.recipient as Record<string, unknown> : {}
                  return <div key={String(delivery.id || index)} className="grid gap-2 rounded-lg border border-white/[0.07] p-3 sm:grid-cols-[minmax(0,1fr)_auto]"><div><p className="break-all text-xs text-white/75">{recipient.kind === 'group' ? `Standard recipient group · To ${String(recipient.to_count ?? 0)} / CC ${String(recipient.cc_count ?? 0)} / BCC ${String(recipient.bcc_count ?? 0)}` : String(recipient.email || 'Recipient unavailable')}</p><p className="mt-1 text-[10px] text-white/75">Attempts {String(delivery.attempt_count ?? 0)} · {formatDate(delivery.created_at, true)}</p>{delivery.error_code ? <p className="mt-1 text-[10px] text-amber-100/65">Error code: {String(delivery.error_code)}</p> : null}</div><span className="self-start rounded border border-white/10 px-2 py-1 text-[10px] font-semibold uppercase text-white/70">{String(delivery.status || 'unknown')}</span></div>
                })}</div> : <p className="rounded-lg border border-white/[0.07] p-3 text-xs text-white/70">No delivery records are available.</p>}
              </div>
              {selectedAttachments.length ? <div>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.13em] text-white/75">Attachments</p>
                <ul className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.07] px-3">
                  {selectedAttachments.map((attachment) => <li key={attachment.id} className="flex items-center justify-between gap-3 py-2.5"><span className="min-w-0 truncate text-xs text-white/75">{attachment.file_name} · {bytesLabel(attachment.file_size)}</span><button type="button" onClick={() => void downloadAttachment(selectedMessage.id, attachment)} className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white/75 hover:bg-white/[0.05]"><ArrowDown size={12} /> Download</button></li>)}
                </ul>
              </div> : null}
              {selectedMessage.status === 'failed' ? canRetryFailedMessage(selectedMessage.status, selectedDeliveries) ? (
                <div className="rounded-lg border border-amber-300/15 bg-amber-300/[0.04] p-3">
                  <p className="text-xs leading-5 text-amber-100/75">Only definitively failed deliveries below the attempt limit will be queued. Review and resolve the failure cause before retrying.</p>
                  <button type="button" disabled={isWorking} onClick={() => void beginRetry()} className="mt-3 rounded-lg border border-amber-300/30 px-3 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-300/10 disabled:opacity-45">Retry failed deliveries</button>
                </div>
              ) : <p className="text-xs leading-5 text-white/75">Retry unavailable: delivery records are missing, ambiguous, still processing, or at the attempt limit.</p> : null}
            </div>
          </section>
        </div>
      ) : null}

      {confirmAction && selectedMessage ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !isWorking) setConfirmAction(null) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="confirm-title" onKeyDown={(event) => { if (event.key === 'Escape' && !isWorking) setConfirmAction(null) }} className="my-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-white/10 bg-[#111214] shadow-2xl">
            <div className="flex items-start justify-between border-b border-white/[0.08] px-5 py-4">
              <div><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-500/10 text-red-200"><ShieldAlert size={18} /></div><h3 id="confirm-title" className="mt-3 text-lg font-semibold text-white">{confirmAction === 'retry' ? 'Confirm failed-delivery retry' : confirmAction === 'send' ? 'Confirm message send' : confirmAction === 'reschedule' ? 'Confirm reschedule' : 'Confirm scheduled send'}</h3><p className="mt-1 text-sm text-white/75">This action cannot be undone once processing begins.</p></div>
              <IconButton label="Close confirmation" autoFocus onClick={() => setConfirmAction(null)} disabled={isWorking}><X size={16} /></IconButton>
            </div>
            <div className="space-y-4 px-5 py-4">
              {requestError ? <p role="alert" className="rounded-lg border border-red-300/20 bg-red-500/[0.08] p-3 text-xs text-red-100">{requestError}</p> : null}
              <div className="rounded-lg border border-white/[0.08] bg-black/20 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-white/75">Subject</p><p className="mt-1 text-sm font-medium text-white/90">{selectedMessage.subject}</p>
                <p className="mt-2 text-xs text-white/75">{selectedMessage.delivery_mode === 'private_bulk' ? 'Private bulk · individual messages; no CC or BCC.' : 'Standard · To and CC are visible to recipients; BCC is hidden.'} Replies go to info@brandnest.in.</p>
                <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-amber-100/75"><AlertCircle size={14} className="mt-0.5 shrink-0" /> Provider acceptance is not proof of delivery. The status changes to Delivered only after delivery confirmation.</p>
              </div>
              <div className="rounded-lg border border-white/[0.08] p-3.5">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-white/75">Recipients · verify before continuing</p>
                <div className="max-h-28 space-y-1.5 overflow-y-auto">
                  {[...((selectedMessage.to_recipients || []).map((recipient) => ({ ...recipient, kind: 'To' }))), ...((selectedMessage.cc_recipients || []).map((recipient) => ({ ...recipient, kind: 'Cc' }))), ...((selectedMessage.bcc_recipients || []).map((recipient) => ({ ...recipient, kind: 'Bcc' })))].map((recipient, index) => <p key={`${recipient.kind}-${recipient.email}-${index}`} className="break-all text-xs text-white/75"><span className="mr-2 inline-block w-7 text-[10px] uppercase text-white/75">{recipient.kind}</span>{recipient.name ? `${recipient.name} · ` : ''}{recipient.email}</p>)}
                  {!selectedMessage.to_recipients?.length && !selectedMessage.cc_recipients?.length && !selectedMessage.bcc_recipients?.length ? <p className="text-xs text-white/75">Recipient details unavailable; close and reload this message before proceeding.</p> : null}
                </div>
              </div>
              {confirmAction === 'retry' ? <div className="rounded-lg border border-white/[0.08] p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-white/75">Message HTML · review before retry</p><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words text-xs text-white/75">{selectedMessage.html || 'Message content unavailable.'}</pre>{selectedMessage.text_body ? <><p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.15em] text-white/75">Plain text</p><pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words text-xs text-white/75">{selectedMessage.text_body}</pre></> : null}{selectedAttachments.length ? <p className="mt-3 text-xs text-white/75">Attachments: {selectedAttachments.map((file) => file.file_name).join(', ')}</p> : null}<p className="mt-3 text-xs text-amber-100/75">Only failed deliveries will be queued; previously successful deliveries are not retried. Investigate unknown outcomes instead of retrying.</p></div> : null}
              {confirmAction === 'schedule' || confirmAction === 'reschedule' ? <div><FormLabel htmlFor="schedule-at">Send date &amp; time</FormLabel><input id="schedule-at" type="datetime-local" value={scheduleAt} onChange={(event) => { setScheduleAt(event.target.value); setScheduleError('') }} min={scheduleMin} aria-invalid={!!scheduleError} aria-describedby={scheduleError ? 'schedule-error' : 'schedule-hint'} className="w-full rounded-lg border border-white/10 bg-[#111214] px-3 py-2.5 text-sm text-white outline-none focus:border-red-400/60" /><p id="schedule-hint" className="mt-1 text-[10px] text-white/75">Time is interpreted in your local timezone.</p>{scheduleError ? <p id="schedule-error" role="alert" className="mt-1 text-xs text-red-200">{scheduleError}</p> : null}</div> : null}
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/[0.08] p-3 text-sm leading-5 text-white/75">
                <input type="checkbox" checked={decisionAuthorized} onChange={(event) => setDecisionAuthorized(event.target.checked)} className="mt-1 h-4 w-4 accent-red-500 focus-visible:ring-2 focus-visible:ring-red-400" />
                I authorize this {confirmAction === 'retry' ? 'retry' : confirmAction === 'send' ? 'send' : 'schedule'} and have verified the recipient list.
              </label>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/[0.08] p-3 text-sm leading-5 text-white/75">
                <input type="checkbox" checked={contentAccurate} onChange={(event) => setContentAccurate(event.target.checked)} className="mt-1 h-4 w-4 accent-red-500 focus-visible:ring-2 focus-visible:ring-red-400" />
                The message content is accurate and approved, including any sensitive information.
              </label>
              {sensitive ? <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-amber-300/15 bg-amber-300/[0.04] p-3 text-sm leading-5 text-amber-100/85"><input type="checkbox" checked={sensitiveConfirmed} onChange={(event) => setSensitiveConfirmed(event.target.checked)} className="mt-1 h-4 w-4 accent-red-500 focus-visible:ring-2 focus-visible:ring-red-400" />This message contains sensitive information; I have verified that every recipient is authorized to receive it.</label> : null}
              {selectedMessage.status === 'unknown' ? <p className="rounded-md border border-red-300/20 bg-red-500/[0.08] p-3 text-xs leading-5 text-red-100">This message has an ambiguous provider result. It cannot be sent again through this confirmation.</p> : null}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-white/[0.08] px-5 py-4 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setConfirmAction(null)} disabled={isWorking} className="rounded-lg border border-white/10 px-4 py-2.5 text-xs font-semibold text-white/70 hover:bg-white/[0.05]">Go back</button>
              <button type="button" onClick={() => void confirmedAction()} disabled={isWorking || !decisionAuthorized || !contentAccurate || (sensitive && !sensitiveConfirmed) || selectedMessage.status === 'unknown' || ((confirmAction === 'schedule' || confirmAction === 'reschedule') && !scheduleAt)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-40">
                {isWorking ? <LoaderCircle className="animate-spin" size={14} /> : confirmAction === 'send' ? <Send size={14} /> : <Clock3 size={14} />}
                {confirmAction === 'retry' ? 'Confirm & queue retry' : confirmAction === 'send' ? 'Confirm & send' : confirmAction === 'reschedule' ? 'Confirm reschedule' : 'Confirm schedule'}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      <footer className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-4 text-[10px] text-white/70 sm:px-7">
        <span>Brandnest communications · Admin only</span><span>Delivery status is webhook-confirmed</span>
      </footer>
    </main>
  )
}

function ResourceError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center px-5 text-center" role="alert">
      <AlertCircle className="text-red-300" size={22} />
      <p className="mt-3 text-sm font-medium text-white/80">Could not load this section</p>
      <p className="mt-1 max-w-md text-xs leading-5 text-white/75">{message}</p>
      <button type="button" onClick={onRetry} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-white/75 hover:bg-white/[0.05]"><RefreshCw size={13} /> Retry request</button>
    </div>
  )
}

function AnalyticsPanel({ data }: { data: Record<string, unknown> }) {
  const totals = data.totals && typeof data.totals === 'object'
    ? data.totals as Record<string, unknown>
    : null
  const metrics = totals ? Object.entries(totals).filter(([, value]) => typeof value === 'number') : []
  if (!metrics.length) {
    return <EmptyPanel icon={BarChart3} title="No analytics for this period" description="The analytics API returned no count metrics for the selected date range." />
  }
  const byStatus = Array.isArray(data.byStatus)
    ? data.byStatus.filter((item): item is { status: string; count: number } =>
      !!item && typeof item === 'object' &&
      typeof (item as { status?: unknown }).status === 'string' &&
      typeof (item as { count?: unknown }).count === 'number',
    )
    : []
  return (
    <div className="p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/70">
        <span>{formatDate(data.from)} â€“ {formatDate(data.to)}</span>
        <span>Generated {formatDate(data.generatedAt, true)}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(([key, value]) => {
          const delivered = key.toLowerCase() === 'delivered'
          const accepted = key.toLowerCase() === 'accepted'
          return <div key={key} className={`rounded-lg border p-4 ${delivered ? 'border-emerald-300/15 bg-emerald-300/[0.035]' : 'border-white/[0.07] bg-black/10'}`}>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/70">{key.replace(/[_-]/g, ' ')}</p>
            <p className={`mt-2 text-2xl font-semibold tracking-tight ${delivered ? 'text-emerald-100' : accepted ? 'text-blue-100' : 'text-white'}`}>{String(value)}</p>
            {accepted ? <p className="mt-1 text-[10px] text-blue-100/45">Provider accepted · not delivered</p> : delivered ? <p className="mt-1 text-[10px] text-emerald-100/45">Webhook-confirmed</p> : null}
          </div>
        })}
      </div>
      {byStatus.length ? <div className="mt-5 overflow-hidden rounded-lg border border-white/[0.07]">
        <div className="grid grid-cols-[minmax(0,1fr)_90px] border-b border-white/[0.07] bg-white/[0.025] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/70"><span>Status</span><span className="text-right">Messages</span></div>
        {byStatus.map((row) => <div key={row.status} className="grid grid-cols-[minmax(0,1fr)_90px] border-b border-white/[0.05] px-4 py-2.5 last:border-0"><span className="text-xs text-white/75">{statusPresentation[row.status as MessageStatus]?.label || row.status}</span><span className="text-right text-xs font-medium text-white/80">{row.count.toLocaleString()}</span></div>)}
      </div> : null}
    </div>
  )
}
