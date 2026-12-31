'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, Download, Printer, RefreshCw, Send, Sparkles, AlertTriangle, Loader2, RotateCcw } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { isAdminEmail } from '@/lib/roles'
import type { CopilotData, DateRange } from '@/lib/ai-copilot/analytics'
import type { AiAction } from '@/lib/ai-copilot/validation'

type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string }

export default function AdminAiPage() {
  const [authorized, setAuthorized] = useState(false)
  const [loading, setLoading] = useState(true)
  const [token, setToken] = useState('')
  const [range, setRange] = useState<DateRange>('30d')
  const [data, setData] = useState<CopilotData | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [conversations, setConversations] = useState<Array<{ id: string; title: string; updated_at: string }>>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [chatLoading, setChatLoading] = useState(false)
  const [error, setError] = useState('')
  const [chatError, setChatError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [draft, setDraft] = useState('')
  const [retryQuestion, setRetryQuestion] = useState('')
  const authenticatedUserId = useRef<string | null>(null)
  const overviewRequestId = useRef(0)

  useEffect(() => {
    let active = true
    const updateSession = (session: { access_token: string; user: { id: string; email?: string } } | null) => {
      if (!active) return
      const sessionToken = session?.access_token || ''
      const email = session?.user.email
      if (!session || !sessionToken || !isAdminEmail(email)) {
        overviewRequestId.current += 1
          authenticatedUserId.current = null
          setAuthorized(false)
          setLoading(false)
          setToken('')
          setData(null)
          setMessages([])
          setConversations([])
          setConversationId(null)
          setRetryQuestion('')
          setHistoryError('')
          setChatError('')
          setError('Administrator access required.')
          return
      }
      if (authenticatedUserId.current !== session.user.id) {
          overviewRequestId.current += 1
          setLoading(true)
          setData(null)
          setMessages([])
          setConversations([])
          setConversationId(null)
          setRetryQuestion('')
          setHistoryError('')
          setChatError('')
          setError('')
      }
      authenticatedUserId.current = session.user.id
      setToken(sessionToken)
      setAuthorized(true)
    }
    supabase.auth.getSession()
      .then(({ data: session, error: sessionError }) => {
          if (sessionError) {
            updateSession(null)
            setError('Unable to verify your administrator session.')
            return
          }
          updateSession(session.session)
      })
      .catch(() => {
          updateSession(null)
          setError('Unable to verify your administrator session.')
      })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => updateSession(session))
    return () => { active = false; subscription.unsubscribe() }
  }, [])

  const loadOverview = useCallback(async (accessToken = token, selectedRange = range) => {
    if (!accessToken) return
    const requestId = ++overviewRequestId.current
    try {
      const response = await fetch(`/api/admin/ai-copilot?data=overview&range=${selectedRange}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      })
      const payload = await response.json().catch(() => ({}))
      if (requestId !== overviewRequestId.current) return
      if (!response.ok) throw new Error(payload.error?.message || 'Unable to load operational data')
      setData(payload.data)
      setConversations(payload.conversations || [])
      setHistoryError(payload.historyError || '')
    } catch (caught) {
      if (requestId === overviewRequestId.current) {
        setError(caught instanceof Error ? caught.message : 'Unable to load operational data')
      }
    } finally {
      if (requestId === overviewRequestId.current) setLoading(false)
    }
  }, [range, token])

  useEffect(() => {
    if (!authorized || !token) return
    const timer = window.setTimeout(() => { void loadOverview(token, range) }, 0)
    return () => window.clearTimeout(timer)
  }, [authorized, token, range, loadOverview])

  function refreshOverview() {
    setLoading(true)
    setError('')
    void loadOverview()
  }

  async function sendMessage(question: string, action?: AiAction, retry = false) {
    const text = question.trim()
    if (!text || !token) return
    setChatLoading(true)
    setChatError('')
    setRetryQuestion(text)
    if (!retry) setMessages(current => [...current, { id: `local-${Date.now()}-${Math.random()}`, role: 'user', content: text }])
    try {
      const response = await fetch('/api/admin/ai-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: text, ...(action ? { action } : {}), range, ...(conversationId ? { conversationId } : {}) }),
      })
      const payload = await response.json().catch(() => ({}))
      if (payload.conversationId) setConversationId(payload.conversationId)
      if (!response.ok) throw new Error(payload.error?.message || 'The copilot request failed')
      setConversationId(payload.conversationId)
      setMessages(current => [...current, { id: `ai-${Date.now()}`, role: 'assistant', content: payload.answer }])
      setRetryQuestion('')
      setDraft('')
      await loadOverview(token, range)
    } catch (caught) {
      setChatError(caught instanceof Error ? caught.message : 'The copilot request failed')
    } finally {
      setChatLoading(false)
    }
  }

  function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void sendMessage(draft)
  }

  async function openConversation(id: string) {
    setChatError('')
    setConversationId(id)
    setRetryQuestion('')
    try {
      const response = await fetch(`/api/admin/ai-copilot?conversationId=${encodeURIComponent(id)}&range=${range}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error?.message || 'Unable to load conversation')
      setMessages((payload.messages || []).map((item: { id: string; role: 'user' | 'assistant'; content: string }) => item))
      setHistoryError('')
    } catch (caught) {
      setChatError(caught instanceof Error ? caught.message : 'Unable to load conversation')
    }
  }

  const maxProjectCount = useMemo(() => {
    if (!data) return 1
    return Math.max(1, ...Object.values(data.projects.statuses || {}))
  }, [data])

  function exportCsv() {
    if (!data) return
    const rows: Array<Array<string | number>> = [
      ['domain', 'metric', 'period', 'value', 'coverage'],
      ['Finance', 'recorded project payments - amount due (all-time; month semantics, no due date)', 'all time', data.finance.status === 'unavailable' ? 'unavailable' : data.finance.totalDue ?? 'unavailable', data.finance.status],
      ['Finance', 'recorded project payments - amount paid (filtered by paid_date)', data.finance.paidPeriod, data.finance.status === 'unavailable' ? 'unavailable' : data.finance.totalPaid ?? 'unavailable', data.finance.status],
      ['Finance', 'malformed amount_due cells', 'all time', data.finance.status === 'unavailable' ? 'unavailable' : data.finance.malformedDueRows ?? 'unavailable', data.finance.status],
      ['Finance', 'malformed amount_paid cells', data.finance.paidPeriod, data.finance.status === 'unavailable' ? 'unavailable' : data.finance.malformedPaidRows ?? 'unavailable', data.finance.status],
      ...Object.entries(data.finance.statuses).map(([status, count]) => ['Finance', `payment status: ${status}`, 'all time', count, data.finance.status] as Array<string | number>),
      ['Lead intake', 'submissions', data.leadIntake.status === 'unavailable' ? 'unavailable' : data.leadIntake.count ?? 'unavailable', data.leadIntake.status],
      ['CRM', 'client records', data.crm.status === 'unavailable' ? 'unavailable' : data.crm.recordCount ?? 'unavailable', data.crm.status],
      ['Projects', 'projects', data.projects.status === 'unavailable' ? 'unavailable' : data.projects.count ?? 'unavailable', data.projects.status],
      ['Orders', 'order records', data.orders.status === 'unavailable' ? 'unavailable' : data.orders.count ?? 'unavailable', data.orders.status],
    ]
    const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `brandnest-ai-${range}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (loading && !authorized) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#090909] text-white">
        <Loader2 className="h-6 w-6 animate-spin text-red-400" />
      </main>
    )
  }

  if (!authorized) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#090909] px-6 text-white">
        <div className="max-w-md text-center">
          <AlertTriangle className="mx-auto mb-4 h-8 w-8 text-red-400" />
          <h1 className="text-2xl font-black">Administrator access required</h1>
          <p className="mt-2 text-sm text-white/75">{error}</p>
          <Link href="/admin" className="mt-6 inline-flex rounded-xl border border-white/10 px-4 py-2 text-sm font-bold">Return to admin</Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#090909] px-4 py-6 text-white sm:px-6 lg:px-8 print:bg-white print:text-black">
      <div className="mx-auto max-w-[1500px]">
        <header className="mb-6 flex flex-col gap-4 border-b border-white/10 pb-5 md:flex-row md:items-end md:justify-between print:border-black/20">
          <div>
            <Link href="/admin" className="mb-4 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-white/70 hover:text-white print:hidden">
              <ArrowLeft className="h-3.5 w-3.5" /> Admin centre
            </Link>
            <p className="text-[0.65rem] font-black uppercase tracking-[0.32em] text-red-400">Brandnest AI</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Your Intelligent Business Copilot</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <select value={range} onChange={event => { setLoading(true); setError(''); setRange(event.target.value as DateRange) }} aria-label="Date range" className="h-10 rounded-lg border border-white/10 bg-[#151515] px-3 text-sm font-bold outline-none focus:border-red-500">
              <option value="today">Today (UTC)</option>
              <option value="thisMonth">This month (UTC)</option>
              <option value="7d">Last 7 calendar days (UTC, including today)</option>
              <option value="30d">Last 30 calendar days (UTC, including today)</option>
              <option value="90d">Last 90 calendar days (UTC, including today)</option>
              <option value="all">All available records</option>
            </select>
            <button type="button" onClick={refreshOverview} className="grid h-10 w-10 place-items-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/10" aria-label="Refresh"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button>
            <button type="button" onClick={exportCsv} disabled={!data} className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 text-sm font-bold hover:bg-white/10 disabled:opacity-40"><Download className="h-4 w-4" /> CSV</button>
            <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 text-sm font-bold hover:bg-white/10"><Printer className="h-4 w-4" /> Print / PDF</button>
          </div>
        </header>

        {error && <div className="mb-4 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>}

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section className="min-w-0">
            {loading && !data ? (
              <div className="grid h-64 place-items-center rounded-2xl border border-white/10 bg-white/[0.03]"><Loader2 className="h-6 w-6 animate-spin text-red-400" /></div>
            ) : data ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Metric title="Recorded project payments" value={data.finance.status === 'unavailable' || data.finance.totalPaid === null ? 'Unavailable' : `${data.finance.truncated ? '≥' : ''}${data.finance.totalPaid.toLocaleString(undefined, { maximumFractionDigits: 2 })} paid`} badge={data.finance.status} detail={data.finance.status === 'unavailable' ? 'No payment total reported' : `${data.finance.truncated ? '10,000+ rows · ' : ''}${data.finance.records ?? '—'} paid-date-window records · currency unknown · ${data.finance.malformedDueRows ?? '—'} malformed due / ${data.finance.malformedPaidRows ?? '—'} malformed paid cells`} accent />
                  <Metric title="Lead intake" value={data.leadIntake.status === 'unavailable' || data.leadIntake.count === null ? 'Unavailable' : `${data.leadIntake.truncated ? '≥' : ''}${data.leadIntake.count}`} badge={data.leadIntake.status} detail={data.leadIntake.status === 'unavailable' ? 'No submission count reported' : `${data.leadIntake.contact ?? '—'} contact · ${data.leadIntake.wizard ?? '—'} wizard · ${data.leadIntake.other ?? 0} other/unknown${data.leadIntake.truncated ? ' · 10,000+ rows' : ''}`} />
                  <Metric title="CRM client records" value={data.crm.status === 'unavailable' || data.crm.recordCount === null ? 'Unavailable' : `${data.crm.truncated ? '≥' : ''}${data.crm.recordCount}`} badge={data.crm.status} detail={data.crm.status === 'unavailable' ? 'No record count reported' : `Separate records, not lead conversions${data.crm.truncated ? ' · 10,000+ rows' : ''}`} />
                  <Metric title="Admin projects" value={data.projects.status === 'unavailable' || data.projects.count === null ? 'Unavailable' : String(data.projects.count)} badge={data.projects.status} detail={data.projects.status === 'unavailable' ? 'No project count reported' : 'Current status counts only'} />
                </div>

                <div className="mt-5 grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
                  <article className="rounded-2xl border border-white/10 bg-[#111] p-5 print:border-black/20 print:bg-white">
                    <div className="flex items-center justify-between">
                      <div><p className="text-[0.62rem] font-black uppercase tracking-[0.24em] text-white/65 print:text-black/65">Coverage</p><h2 className="mt-1 text-lg font-black">Recorded project payments</h2></div>
                      <span className={`rounded-full border px-2.5 py-1 text-[0.65rem] font-black uppercase ${data.finance.status === 'verified' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : 'border-amber-400/30 bg-amber-400/10 text-amber-300'}`}>{data.finance.status}</span>
                    </div>
                    <div className="mt-5 grid gap-5 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-bold text-white/75 print:text-black/75">Amount due (all-time)</p>
                        <p className="mt-1 text-2xl font-black text-white print:text-black">{data.finance.status === 'unavailable' || data.finance.totalDue === null ? '—' : `${data.finance.truncated ? '≥' : ''}${data.finance.totalDue.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}</p>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white/75 print:text-black/75">Amount paid (selected paid-date range)</p>
                        <p className="mt-1 text-2xl font-black text-white print:text-black">{data.finance.status === 'unavailable' || data.finance.totalPaid === null ? '—' : `${data.finance.truncated ? '≥' : ''}${data.finance.totalPaid.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}</p>
                      </div>
                    </div>
                    <p className="mt-4 text-xs leading-relaxed text-amber-200/75">Currency is unspecified. Amount due and payment status counts are all-time; status counts include pending and undated records. Amount due has month semantics but no due timestamp. Amount paid is filtered by paid_date for the selected window; undated records are excluded from ranged views. Malformed due cells are all-time, while malformed paid cells use this paid-date window. These are recorded project payment figures, not company revenue or audited totals.</p>
                    <div className="mt-4 border-t border-white/10 pt-3">
                      <p className="text-xs font-bold text-white/75 print:text-black/75">Payment statuses (all-time)</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {Object.entries(data.finance.statuses).map(([status, count]) => <span key={status} className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-white/70">{status}: {count}</span>)}
                        {Object.keys(data.finance.statuses).length === 0 && <span className="text-xs text-white/70">No payment status data available.</span>}
                      </div>
                    </div>
                  </article>

                  <article className="rounded-2xl border border-white/10 bg-[#111] p-5 print:border-black/20 print:bg-white">
                    <p className="text-[0.62rem] font-black uppercase tracking-[0.24em] text-white/65">Project status</p>
                    <div className="mt-4 space-y-3">
                      {Object.entries(data.projects.statuses).map(([status, count]) => (
                        <div key={status}>
                          <div className="mb-1 flex justify-between text-xs font-bold"><span>{status}</span><span>{count}</span></div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-red-500" style={{ width: `${(count / maxProjectCount) * 100}%` }} /></div>
                        </div>
                      ))}
                      {Object.keys(data.projects.statuses).length === 0 && <p className="text-sm text-white/70">No project status data available.</p>}
                    </div>
                    <p className="mt-4 text-xs text-white/70">Current state only; this count is not filtered by the reporting window. due_day is not used to infer deadlines or delays.</p>
                  </article>
                </div>

                <article className="mt-4 rounded-2xl border border-white/10 bg-[#111] p-5 print:border-black/20 print:bg-white">
                  <div className="flex items-center justify-between">
                    <div><p className="text-[0.62rem] font-black uppercase tracking-[0.24em] text-white/65">Data coverage rail</p><h2 className="mt-1 text-lg font-black">Verified and unavailable domains</h2></div>
                    <Sparkles className="h-5 w-5 text-red-400" />
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {[
                      ['Recorded project payments', data.finance.status],
                      ['Lead intake', data.leadIntake.status],
                      ['CRM records', data.crm.status],
                      ['Projects', data.projects.status],
                      ['Order counts', data.orders.status],
                      ...data.unavailable.map(item => [item.domain, 'unavailable'] as [string, string]),
                    ].map(([name, status]) => (
                      <div key={name} className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2.5">
                        <span className="text-xs font-bold">{name}</span>
                        <span className={`text-[0.62rem] font-black uppercase ${status === 'verified' ? 'text-emerald-300' : status === 'partial' ? 'text-amber-300' : 'text-white/65'}`}>{status}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 space-y-1">
                    {data.unavailable.map(item => <p key={item.domain} className="text-xs text-white/70">{item.domain}: {item.reason}</p>)}
                  </div>
                </article>
              </>
            ) : null}
          </section>

          <aside className="rounded-2xl border border-white/10 bg-[#111] print:hidden">
            <div className="border-b border-white/10 p-4">
              <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-red-400" /><h2 className="font-black">AI copilot</h2></div>
              <p className="mt-1 text-xs text-white/70">Fixed aggregate queries · no mutations</p>
            </div>
            <div className="max-h-[340px] overflow-y-auto p-4">
              {messages.length === 0 && (
                <div className="space-y-2">
                  {([
                    ['overview', 'Give me a verified operational overview'],
                    ['finance', 'Summarize recorded project payments'],
                    ['leads', 'Compare lead intake and CRM record counts'],
                    ['projects', 'Show project status counts'],
                    ['briefing', 'Give me a daily operational briefing'],
                  ] as Array<[AiAction, string]>).map(([action, suggestion]) => (
                    <button key={action} type="button" onClick={() => void sendMessage(suggestion, action)} disabled={chatLoading} className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left text-xs font-bold text-white/75 hover:border-red-400/40 hover:text-white disabled:opacity-40">
                      {action === 'finance' ? 'Recorded project payments' : action === 'briefing' ? 'Daily briefing' : action === 'leads' ? 'Lead and CRM coverage' : action === 'projects' ? 'Project status summary' : 'Operational overview'}
                    </button>
                  ))}
                </div>
              )}
              <div className="space-y-3">
                {messages.map(message => (
                  <div key={message.id} className={`rounded-xl px-3 py-2.5 text-xs leading-relaxed ${message.role === 'user' ? 'ml-8 border border-white/10 bg-white/[0.04] text-white/70' : 'mr-4 border border-red-400/20 bg-red-500/[0.07] text-white/90'}`}>
                    {message.content}
                  </div>
                ))}
              </div>
              {chatLoading && <div className="mt-3 flex items-center gap-2 text-xs text-red-300"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Analysing verified aggregates</div>}
              {chatError && <div role="alert" className="mt-3 rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200">{chatError}</div>}
              {historyError && <div className="mt-3 rounded-lg border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100">{historyError}</div>}
            </div>
            <form onSubmit={submitQuestion} className="border-t border-white/10 p-3">
              {retryQuestion && chatError && (
                <button type="button" onClick={() => void sendMessage(retryQuestion, undefined, true)} disabled={chatLoading} className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold text-red-300 hover:text-red-200 disabled:opacity-50">
                  <RotateCcw className="h-3 w-3" /> Retry last question
                </button>
              )}
              <div className="flex gap-2">
                <input value={draft} onChange={event => setDraft(event.target.value)} maxLength={500} placeholder="Ask about verified operational data…" aria-label="Ask Brandnest AI" className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs text-white outline-none placeholder:text-white/65 focus:border-red-400/50" />
                <button type="submit" disabled={chatLoading || !draft.trim()} aria-label="Send question" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-600 text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"><Send className="h-4 w-4" /></button>
              </div>
              <p className="mt-2 text-[0.62rem] leading-relaxed text-white/70">Your sanitized question is sent to Gemini with fixed instructions and aggregate-only data. Common emails and phones are redacted; no database PII or prior message text/assistant replies are sent. Follow-ups may include fixed categories only.</p>
            </form>
            {conversations.length > 0 && (
              <div className="border-t border-white/10 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[0.62rem] font-black uppercase tracking-[0.2em] text-white/65">Recent conversations</p>
                  <button type="button" onClick={() => { setConversationId(null); setMessages([]); setChatError(''); setRetryQuestion('') }} className="text-[0.62rem] font-bold text-red-300 hover:text-red-200">New chat</button>
                </div>
                <div className="space-y-1">
                  {conversations.slice(0, 5).map(item => (
                    <button key={item.id} type="button" onClick={() => void openConversation(item.id)} className={`block w-full truncate rounded-lg px-2 py-2 text-left text-xs ${conversationId === item.id ? 'bg-red-600 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white'}`}>{item.title}</button>
                  ))}
                </div>
              </div>
            )}
            {conversations.length === 0 && messages.length > 0 && (
              <div className="border-t border-white/10 p-3 text-right">
                <button type="button" onClick={() => { setConversationId(null); setMessages([]); setChatError(''); setRetryQuestion('') }} className="text-[0.62rem] font-bold text-red-300 hover:text-red-200">New chat</button>
              </div>
            )}
          </aside>
        </div>
      </div>
    </main>
  )
}

function Metric({ title, value, badge, detail, accent = false }: { title: string; value: string; badge: string; detail: string; accent?: boolean }) {
  return (
    <article className={`rounded-2xl border p-4 ${accent ? 'border-red-400/25 bg-red-500/[0.055]' : 'border-white/10 bg-[#111]'}`}>
      <div className="flex items-start justify-between gap-2"><p className="text-xs font-bold text-white/75 print:text-black/75">{title}</p><span className={`rounded-full px-2 py-0.5 text-[0.58rem] font-black uppercase ${badge === 'verified' ? 'bg-emerald-400/10 text-emerald-300' : badge === 'partial' ? 'bg-amber-400/10 text-amber-300' : 'bg-white/8 text-white/65'}`}>{badge}</span></div>
      <p className="mt-3 text-2xl font-black tracking-tight text-white print:text-black">{value}</p>
      <p className="mt-1 text-[0.68rem] text-white/65 print:text-black/65">{detail}</p>
    </article>
  )
}
