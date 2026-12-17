'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowUpRight, CalendarDays, Clock3, Copy, FileWarning, Mail, MessageCircle, Pencil, Plus, RefreshCw, Video, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { isAdminEmail } from '@/lib/admin-email'
import { getRole } from '@/lib/roles'
import { AdminMeetings } from './AdminMeetings'
import { scheduleReadiness } from './schedule-readiness'

type Meeting = {
  id: string
  title: string
  description: string
  startsAt: string
  durationMinutes: number
  status: 'scheduled' | 'cancelled'
  inviteUrl: string
  hostId: string
}
type MeetingInput = { title: string; description: string; startsAt: string; durationMinutes: number; password?: string }
type ApiError = { error?: { code?: string; message?: string } }

class MeetRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

const fieldClass = 'mt-2 w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-red-400 focus:ring-2 focus:ring-red-500/30'
const secondaryClass = 'inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm font-medium text-white/75 transition hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 disabled:opacity-50'

function localDateTime(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.access_token) throw new Error('Please sign in to manage your meetings.')
  const headers = new Headers(options.headers)
  headers.set('Authorization', `Bearer ${data.session.access_token}`)
  const response = await fetch(url, { ...options, headers, cache: 'no-store' })
  const result = await response.json().catch(() => null) as (T & ApiError) | null
  if (!response.ok) {
    const message = response.status === 401 ? 'Your session has expired. Please sign in again.'
      : response.status === 403 ? 'You do not have permission to access this meeting information.'
      : response.status === 409 ? 'This meeting has already changed. Refresh and try again.'
      : response.status === 429 ? 'Too many requests. Please wait a moment and try again.'
      : result?.error?.message || 'Something went wrong. Please try again.'
    throw new MeetRequestError(message, response.status)
  }
  if (!result) throw new Error('The server returned an empty response.')
  return result
}

function readableDate(value: string) {
  return new Date(value).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function MeetDashboard() {
  const [items, setItems] = useState<Meeting[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [listLoaded, setListLoaded] = useState(false)
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [workingId, setWorkingId] = useState('')
  const [editing, setEditing] = useState<Meeting | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [mode, setMode] = useState<'instant' | 'scheduled'>('scheduled')
  const [startsAt, setStartsAt] = useState('')
  const [duration, setDuration] = useState(30)
  const [password, setPassword] = useState('')
  const [signedOut, setSignedOut] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [isEmployee, setIsEmployee] = useState(false)
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  const [now, setNow] = useState(0)
  const requestKey = useRef<{ fingerprint: string; body: string; key: string } | null>(null)
  const authVersion = useRef(0)

  const load = useCallback(async () => {
    const version = authVersion.current
    setLoading(true)
    setLoadError('')
    setListLoaded(false)
    try {
      const { data } = await supabase.auth.getSession()
      if (version !== authVersion.current) return
      if (!data.session) {
        setSignedOut(true)
        setIsAdmin(false)
        setIsEmployee(false)
        setItems([])
        return
      }
      setSignedOut(false)
      const { data: userData, error: userError } = await supabase.auth.getUser(data.session.access_token)
      if (version !== authVersion.current) return
      if (userError || !userData.user) {
        setIsAdmin(false)
        setIsEmployee(false)
        throw new Error('Your identity could not be verified. Please refresh or sign in again.')
      }
      setIsAdmin(isAdminEmail(userData.user.email))
      setIsEmployee(getRole(userData.user.email) !== 'customer')
      const result = await api<{ items: Meeting[] }>('/api/meet/meetings')
      if (version !== authVersion.current) return
      setItems(result.items)
      setListLoaded(true)
      setNow(Date.now())
    } catch (err) {
      if (version === authVersion.current) setLoadError(`Your meeting agenda is unavailable. ${err instanceof Error ? err.message : 'Please try again.'}`)
    } finally { if (version === authVersion.current) setLoading(false) }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(load)
    const timer = window.setInterval(() => setNow(Date.now()), 30000)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' || event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        authVersion.current += 1
        setIsAdmin(false)
        setIsEmployee(false)
        setItems([])
        void Promise.resolve().then(load)
      }
    })
    return () => { authVersion.current += 1; window.clearInterval(timer); subscription.unsubscribe() }
  }, [load])

  function resetForm() {
    setEditing(null); setTitle(''); setDescription(''); setStartsAt(''); setDuration(30); setPassword(''); setMode('scheduled')
    requestKey.current = null
  }

  function edit(meeting: Meeting) {
    setEditing(meeting); setTitle(meeting.title); setDescription(meeting.description)
    setStartsAt(localDateTime(new Date(meeting.startsAt))); setDuration(meeting.durationMinutes); setMode('scheduled'); setPassword('')
    setError(''); setNotice('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (scheduleReadiness(listLoaded, loading, saving) !== 'ready') return
    const date = mode === 'instant' && !editing ? new Date() : new Date(startsAt)
    if (Number.isNaN(date.getTime())) { setError('Choose a valid start date and time.'); return }
    if (password && (password.length < 8 || new TextEncoder().encode(password).length > 256)) { setError('Passwords must be at least 8 characters and at most 256 UTF-8 bytes.'); return }
    const payload: MeetingInput = {
      title: title.trim(), description, startsAt: date.toISOString(), durationMinutes: duration,
      ...(!editing && password ? { password } : {}),
    }
    if (!payload.title || /[\u0000-\u001f\u007f]/.test(payload.title)) { setError('Enter a title without control characters.'); return }
    setSaving(true); setError(''); setNotice('')
    try {
      const fingerprint = JSON.stringify({ title: payload.title, description, mode, startsAt, duration, password })
      let body = JSON.stringify(payload)
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (!editing) {
        if (!requestKey.current || requestKey.current.fingerprint !== fingerprint) requestKey.current = { fingerprint, body, key: crypto.randomUUID() }
        body = requestKey.current.body
        headers['Idempotency-Key'] = requestKey.current.key
      }
      const result = await api<{ meeting: Meeting }>(editing ? `/api/meet/meetings/${encodeURIComponent(editing.id)}` : '/api/meet/meetings', {
        method: editing ? 'PATCH' : 'POST', headers, body,
      })
      setItems(current => [result.meeting, ...current.filter(item => item.id !== result.meeting.id)])
      setNow(Date.now())
      setNotice(editing ? 'Meeting schedule updated.' : 'Meeting schedule created. Video joining is unavailable pending secure admission; the link cannot start a call.')
      setTab('upcoming')
      resetForm()
    } catch (err) {
      if (err instanceof MeetRequestError && err.status === 503) {
        setListLoaded(false)
        setLoadError('Meeting service unavailable. Refresh to retry loading your agenda.')
      } else {
        setError(err instanceof Error ? err.message : 'Could not save your meeting.')
      }
    }
    finally { setSaving(false) }
  }

  async function cancel(meeting: Meeting) {
    if (!window.confirm(`Cancel “${meeting.title}”? This does not end a call already in progress.`)) return
    setWorkingId(meeting.id); setError(''); setNotice('')
    try {
      const result = await api<{ meeting: Meeting }>(`/api/meet/meetings/${encodeURIComponent(meeting.id)}/cancel`, { method: 'POST' })
      setItems(current => current.map(item => item.id === meeting.id ? result.meeting : item))
      if (editing?.id === meeting.id) resetForm()
      setNotice('Meeting cancelled. An active provider call is not ended automatically.')
    } catch (err) {
      if (err instanceof MeetRequestError && err.status === 503) {
        setListLoaded(false)
        setLoadError('Meeting service unavailable. Refresh to retry loading your agenda.')
      } else {
        setError(err instanceof Error ? err.message : 'Could not cancel this meeting.')
      }
    }
    finally { setWorkingId('') }
  }

  async function copyInvitation(meeting: Meeting) {
    try {
      await navigator.clipboard.writeText(`${meeting.title}\n${readableDate(meeting.startsAt)} · ${meeting.durationMinutes} min\n${meeting.inviteUrl}\nVideo joining is unavailable pending secure admission. This link cannot currently start a call.`)
      setNotice('Meeting details copied. The link cannot currently start a call. Share any password separately.')
    } catch { setError('Could not copy the invitation. Please copy the meeting link manually.') }
  }

  const upcoming = items.filter(item => item.status === 'scheduled' && new Date(item.startsAt).getTime() + item.durationMinutes * 60000 >= now).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  const past = items.filter(item => item.status === 'cancelled' || new Date(item.startsAt).getTime() + item.durationMinutes * 60000 < now).sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
  const shown = tab === 'upcoming' ? upcoming : past
  const scheduleState = scheduleReadiness(listLoaded, loading, saving)

  return (
    <main className="min-h-screen bg-[#0b0b0c] text-[#f5f2ef]">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
          <Link href="/" className="flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-red-400">
            <Image src="/brandnest-logo.png" alt="" width={38} height={38} className="rounded-full" />
            <span className="text-sm font-bold tracking-tight">brandnest <span className="font-normal text-white/50">/ meet</span></span>
          </Link>
          <div className="flex items-center gap-2">
            {isEmployee && (
              <Link href="/employee/reports" aria-label="Report an employee" title="Report an employee" className={secondaryClass}>
                <FileWarning size={15} className="text-red-300" />
                <span>Report</span>
              </Link>
            )}
            <button type="button" onClick={() => void load()} disabled={loading} className={secondaryClass}><RefreshCw size={15} /> Refresh</button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div><p className="text-xs font-bold uppercase tracking-[0.23em] text-red-400">Your meeting space</p><h1 className="mt-3 text-4xl font-semibold tracking-tight text-[#f5f2ef] sm:text-5xl">Better together.</h1><p className="mt-4 max-w-xl text-sm leading-6 text-white/60 sm:text-base">Create and manage meeting schedules in one place.</p></div>
          <span className="rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-xs font-medium text-white/60">Meeting schedules</span>
        </div>
        <div className="mt-10 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-4 py-3 text-sm leading-6 text-amber-100/80"><strong>All video joining is unavailable pending secure admission.</strong> Invitation links cannot currently start calls. Schedules can be managed when the meeting service is available; recording, transcription and AI features are not available.</div>
        {error && <div role="alert" className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>}
        {notice && <div role="status" className="mt-5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">{notice}</div>}
        {signedOut ? <div className="mt-8 rounded-2xl border border-white/10 bg-[#151516] p-8"><h2 className="text-xl font-semibold text-[#f5f2ef]">Sign in to get started</h2><p className="mt-2 text-sm text-white/60">Any Brandnest account can create and manage meetings.</p><Link href="/login" className="mt-5 inline-flex rounded-xl bg-red-600 px-4 py-3 text-sm font-semibold hover:bg-red-500">Sign in</Link></div> : (
          <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(300px,380px)_1fr]">
            <section className="rounded-3xl border border-white/10 bg-[#151516] p-6 sm:p-7">
              <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">{editing ? 'Edit meeting' : 'Create a meeting'}</p><h2 className="mt-3 text-2xl font-semibold tracking-tight text-[#f5f2ef]">{editing ? 'Change the details.' : 'Set the scene.'}</h2></div><div className="rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-red-400"><Plus size={19} /></div></div>
              <form onSubmit={submit} className="mt-7 space-y-4">
                {!editing && <fieldset><legend className="text-sm font-medium text-white/85">When</legend><div className="mt-2 grid grid-cols-2 rounded-xl border border-white/10 bg-black/30 p-1">{(['instant', 'scheduled'] as const).map(value => <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)} className={`rounded-lg px-3 py-2 text-sm font-medium transition ${mode === value ? 'bg-white/10 text-white' : 'text-white/50 hover:text-white'}`}>{value === 'instant' ? 'Schedule for now' : 'Choose a time'}</button>)}</div></fieldset>}
                <label className="block text-sm font-medium text-white/85">Meeting title<input className={fieldClass} value={title} onChange={e => setTitle(e.target.value)} maxLength={200} required placeholder="e.g. Project catch-up" /></label>
                <label className="block text-sm font-medium text-white/85">Description <span className="font-normal text-white/40">optional</span><textarea className={`${fieldClass} min-h-20 resize-y`} value={description} onChange={e => setDescription(e.target.value)} maxLength={4000} placeholder="What are we meeting about?" /></label>
                {(mode === 'scheduled' || editing) && <label className="block text-sm font-medium text-white/85">Start date &amp; time<input className={`${fieldClass} [color-scheme:dark]`} type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} required /></label>}
                <label className="block text-sm font-medium text-white/85">Duration in minutes<input className={fieldClass} type="number" min={1} max={1440} required value={duration} onChange={e => setDuration(Number(e.target.value))} /></label>
                {!editing && <label className="block text-sm font-medium text-white/85">Password <span className="font-normal text-white/40">optional</span><input className={fieldClass} type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" /><span className="mt-2 block text-xs font-normal text-white/45">Share the password separately from the invite.</span></label>}
                <button disabled={scheduleState !== 'ready'} aria-describedby={scheduleState !== 'ready' ? 'schedule-availability' : undefined} className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Saving…' : editing ? 'Save changes' : 'Create schedule'} <ArrowUpRight size={17} /></button>
                {scheduleState !== 'ready' && <div id="schedule-availability" role="status" className="rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-xs leading-5 text-white/70">
                  {scheduleState === 'checking' ? 'Checking your meeting service…' : scheduleState === 'saving' ? 'Saving your schedule…' : <>Scheduling is paused because meeting service availability could not be confirmed. <button type="button" onClick={() => void load()} className="font-semibold text-red-300 underline underline-offset-2 hover:text-red-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400">Refresh and retry</button>.</>}
                </div>}
                {editing && <button type="button" onClick={resetForm} className="w-full py-2 text-sm text-white/55 hover:text-white">Discard changes</button>}
              </form>
            </section>
            <section>
              <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">Your agenda</p><h2 className="mt-3 text-2xl font-semibold tracking-tight text-[#f5f2ef]">Meetings, in one place.</h2></div><div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">{(['upcoming', 'past'] as const).map(value => <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)} className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === value ? 'bg-white/10 text-white' : 'text-white/50 hover:text-white'}`}>{value === 'upcoming' ? `Upcoming${listLoaded ? ` (${upcoming.length})` : ''}` : `Past & cancelled${listLoaded ? ` (${past.length})` : ''}`}</button>)}</div></div>
              {loading ? <p role="status" className="mt-8 text-sm text-white/60">Loading your meetings…</p> : loadError ? <p role="alert" className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{loadError}</p> : shown.length === 0 ? <div className="mt-6 rounded-3xl border border-dashed border-white/15 px-6 py-14 text-center"><CalendarDays className="mx-auto text-white/35" size={26} /><h3 className="mt-5 text-lg font-semibold text-[#f5f2ef]">Nothing here yet.</h3><p className="mt-2 text-sm text-white/50">{tab === 'upcoming' ? 'Create a schedule to see it here.' : 'Past and cancelled meetings will appear here.'}</p></div> : <div className="mt-6 space-y-3">{shown.map(meeting => {
                const invitation = `${meeting.title}\n${readableDate(meeting.startsAt)} · ${meeting.durationMinutes} min\n${meeting.inviteUrl}\nVideo joining is unavailable pending secure admission. This link cannot currently start a call.`
                return <article key={meeting.id} className="rounded-2xl border border-white/10 bg-[#151516] p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><span className={`text-xs font-bold uppercase tracking-[0.17em] ${meeting.status === 'cancelled' ? 'text-white/45' : 'text-red-400'}`}>{meeting.status === 'cancelled' ? 'Cancelled' : tab === 'past' ? 'Past' : 'Scheduled'}</span><h3 className="mt-2 break-words text-xl font-semibold text-[#f5f2ef]">{meeting.title}</h3>{meeting.description && <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-white/55">{meeting.description}</p>}</div>{meeting.status === 'scheduled' && tab === 'upcoming' && <Link href={`/meet/${encodeURIComponent(meeting.id)}`} className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400"><Video size={16} /> View details</Link>}</div>
                  <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/60"><span className="flex items-center gap-2"><CalendarDays size={15} />{readableDate(meeting.startsAt)}</span><span className="flex items-center gap-2"><Clock3 size={15} />{meeting.durationMinutes} min</span></div>
                  {meeting.status === 'scheduled' && <><div className="mt-5 break-all rounded-lg bg-black/30 px-3 py-2 text-xs text-white/55">Details link (cannot start a call): {meeting.inviteUrl}</div><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => void copyInvitation(meeting)} className={secondaryClass}><Copy size={15} /> Copy details</button><a href={`mailto:?subject=${encodeURIComponent(`Meeting details: ${meeting.title}`)}&body=${encodeURIComponent(invitation)}`} className={secondaryClass}><Mail size={15} /> Email</a><a href={`https://wa.me/?text=${encodeURIComponent(invitation)}`} target="_blank" rel="noopener noreferrer" className={secondaryClass}><MessageCircle size={15} /> WhatsApp</a><button type="button" onClick={() => edit(meeting)} className={secondaryClass}><Pencil size={15} /> Edit</button><button type="button" onClick={() => void cancel(meeting)} disabled={workingId === meeting.id} className={secondaryClass}><X size={15} /> Cancel</button></div></>}
                </article>
              })}</div>}
            </section>
          </div>
        )}
        {isAdmin && !signedOut && <AdminMeetings request={api} onChanged={() => void load()} />}
      </div>
    </main>
  )
}
