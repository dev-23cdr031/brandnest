'use client'

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, ArrowLeft, CheckCircle2, FileWarning, Loader2, LockKeyhole, Send, X } from 'lucide-react'
import { DashboardHeader } from '@/components/dashboard/DashboardHeader'
import { localDateInputValue, REPORT_CATEGORIES, type DirectoryTarget } from '@/lib/employee-reports/core'
import { getDashboardPath, getRole } from '@/lib/roles'
import { supabase } from '@/lib/supabase'

type FormValues = {
  categories: string[]
  reason: string
  description: string
  incidentDate: string
}

type SubmissionAttempt = { signature: string; key: string }

const emptyForm = (): FormValues => ({
  categories: [],
  reason: '',
  description: '',
  incidentDate: '',
})

export default function EmployeeReportsPage() {
  const router = useRouter()
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [targets, setTargets] = useState<Omit<DirectoryTarget, 'reportable'>[]>([])
  const [targetsReloadKey, setTargetsReloadKey] = useState(0)
  const [selected, setSelected] = useState<Omit<DirectoryTarget, 'reportable'> | null>(null)
  const [values, setValues] = useState<FormValues>(emptyForm)
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const attempt = useRef<SubmissionAttempt | null>(null)

  useEffect(() => {
    let active = true
    async function checkSession() {
      try {
        const [{ data, error: userError }, { data: sessionData, error: sessionError }] = await Promise.all([
          supabase.auth.getUser(),
          supabase.auth.getSession(),
        ])
        if (userError || sessionError) throw new Error('Unable to verify your sign-in. Please try again.')
        const user = data.user
        if (!user?.email || getRole(user.email) === 'customer') {
          router.replace('/login')
          return
        }
        if (!sessionData.session?.access_token) {
          router.replace('/login')
          return
        }
        if (active) {
          setUserEmail(user.email)
          setAccessToken(sessionData.session.access_token)
          setAuthLoading(false)
        }
      } catch {
        if (active) {
          setAuthError('We could not verify your employee access. Please sign in again.')
          setAuthLoading(false)
        }
      }
    }
    void checkSession()
    return () => { active = false }
  }, [router])

  useEffect(() => {
    if (!accessToken) return
    let active = true
    void fetch('/api/employee-reports/targets', {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    })
      .then(async response => {
        const payload = await response.json()
        if (!response.ok) throw new Error('Employee directory could not be loaded. Please try again.')
        if (active) setTargets(Array.isArray(payload.targets) ? payload.targets : [])
      })
      .catch(error => {
        if (active) setLoadError(error instanceof Error ? error.message : 'Employee directory could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [accessToken, targetsReloadKey])

  function openForm(target: Omit<DirectoryTarget, 'reportable'>) {
    setSelected(target)
    setValues(emptyForm())
    setFormError('')
    setSubmitted(false)
    attempt.current = null
  }

  function closeForm() {
    if (submitting) return
    setSelected(null)
    setFormError('')
    setSubmitted(false)
    attempt.current = null
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || !accessToken || submitting) return
    setFormError('')
    if (!values.categories.length || !values.reason.trim() || values.description.trim().length < 10 || !values.incidentDate) {
      setFormError('Choose at least one category and complete each required field. Description must be at least 10 characters.')
      return
    }
    const submission = {
      targetEmployeeId: selected.employee_id,
      categories: values.categories,
      reason: values.reason.trim(),
      description: values.description.trim(),
      incidentDate: values.incidentDate,
    }
    const signature = JSON.stringify(submission)
    if (!attempt.current || attempt.current.signature !== signature) {
      attempt.current = { signature, key: crypto.randomUUID() }
    }

    setSubmitting(true)
    try {
      const response = await fetch('/api/employee-reports', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...submission, idempotencyKey: attempt.current.key }),
        cache: 'no-store',
      })
      const payload = await response.json()
      if (!response.ok) {
        setFormError(payload?.error?.message || 'Your report could not be submitted. Please try again.')
        return
      }
      setSubmitted(true)
      attempt.current = null
    } catch {
      setFormError('We could not confirm submission. Retry to safely check the same report, or cancel to start again.')
    } finally {
      setSubmitting(false)
    }
  }

  const userName = userEmail ? userEmail.split('@')[0] : 'Employee'
  const roleLabel = {
    admin: 'Administrator',
    hr: 'HR Manager',
    crm: 'CRM Manager',
    tester: 'Project Tester',
    developer: 'Full Stack Developer',
    'video-editor': 'Video Editor',
    influencer: 'Instagram Influencer',
    customer: 'Customer',
  }[getRole(userEmail)]

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080808] text-white">
        <p className="flex items-center gap-3 text-sm text-white/70"><Loader2 className="h-5 w-5 animate-spin text-red-400" />Verifying employee access…</p>
      </main>
    )
  }

  if (authError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080808] px-4 text-white">
        <section role="alert" className="max-w-lg rounded-2xl border border-red-400/25 bg-[#111] p-6">
          <h1 className="text-lg font-bold text-white">Access could not be verified</h1>
          <p className="mt-2 text-sm text-white/60">{authError}</p>
          <button type="button" onClick={() => router.replace('/login')} className="mt-5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold hover:bg-red-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300">Return to sign in</button>
        </section>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#080808] text-white">
      <DashboardHeader brandLabel="BRANDNEST / PEOPLE" title="Employee Reports" userName={userName} roleLabel={roleLabel} />
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
        <Link
          href={getDashboardPath(userEmail)}
          className="mb-6 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-sm font-semibold text-white/85 transition hover:border-red-400/40 hover:bg-red-500/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300"
        >
          <ArrowLeft className="h-4 w-4 text-red-300" aria-hidden="true" />
          Back to dashboard
        </Link>

        <section className="mb-8 flex gap-4 rounded-2xl border border-red-400/20 bg-[linear-gradient(115deg,rgba(120,20,20,.17),rgba(255,255,255,.025)_58%,rgba(0,0,0,.2))] p-5 sm:p-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-red-400/20 bg-red-500/10">
            <LockKeyhole className="h-5 w-5 text-red-300" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-semibold text-white">A private channel for workplace concerns</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-white/60">
              Reports are sent securely to the Brandnest Admin team. They are not visible to other employees, and your verified account is recorded with your report. Share factual details and the date of the incident.
            </p>
          </div>
        </section>

        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-300/75">Private employee directory</p>
            <h2 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">Who is your concern about?</h2>
          </div>
          {!loading && !loadError && <p className="text-xs text-white/65">{targets.length} eligible colleagues</p>}
        </div>

        {loading && (
          <div role="status" className="grid gap-3 sm:grid-cols-2">
            {[1, 2, 3, 4].map(item => <div key={item} className="h-[88px] animate-pulse rounded-xl border border-white/8 bg-white/[0.025]" />)}
            <span className="sr-only">Loading eligible employees…</span>
          </div>
        )}

        {loadError && (
          <section role="alert" className="rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-5">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
              <div><h3 className="font-semibold text-white">Directory unavailable</h3><p className="mt-1 text-sm text-white/65">{loadError}</p></div>
            </div>
            <button type="button" onClick={() => { setLoading(true); setLoadError(''); setTargetsReloadKey(current => current + 1) }} className="mt-4 rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300">Try again</button>
          </section>
        )}

        {!loading && !loadError && targets.length === 0 && (
          <section className="rounded-2xl border border-white/10 bg-white/[0.025] px-6 py-12 text-center">
            <FileWarning className="mx-auto h-8 w-8 text-white/30" />
            <h3 className="mt-3 font-semibold text-white">No eligible colleagues are listed</h3>
            <p className="mt-1 text-sm text-white/65">Please contact an administrator if you need help.</p>
          </section>
        )}

        {!loading && !loadError && targets.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2">
            {targets.map((target, index) => (
              <li key={target.employee_id} className="flex min-w-0 items-center gap-4 rounded-xl border border-white/10 bg-[#101010] px-4 py-4 transition hover:border-white/20">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-sm font-bold text-white/50">{String(index + 1).padStart(2, '0')}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-white">{target.display_name}</p>
                  <p className="mt-0.5 truncate text-xs text-white/60">{target.position} <span aria-hidden="true">·</span> {target.department}</p>
                </div>
                <button type="button" onClick={() => openForm(target)} aria-label={`Report ${target.display_name}`} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-200 transition hover:border-red-400/50 hover:bg-red-500/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300">
                  <FileWarning className="h-4 w-4" aria-hidden="true" /><span>Report</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-5" onMouseDown={event => { if (event.target === event.currentTarget) closeForm() }}>
          <section role="dialog" aria-modal="true" aria-labelledby="report-dialog-title" className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-white/10 bg-[#111] p-5 shadow-2xl sm:rounded-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-red-300/75">Confidential report</p>
                <h2 id="report-dialog-title" className="mt-1 text-xl font-black text-white sm:text-2xl">Report a workplace concern</h2>
              </div>
              <button type="button" onClick={closeForm} disabled={submitting} aria-label="Close report form" className="rounded-lg p-2 text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-300"><X className="h-5 w-5" /></button>
            </div>

            {submitted ? (
              <div role="status" className="py-9 text-center">
                <CheckCircle2 className="mx-auto h-11 w-11 text-emerald-400" />
                <h3 className="mt-4 text-xl font-bold text-white">Report submitted</h3>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-white/60">Your report has been securely shared with the Admin team. Thank you for providing the information.</p>
                <button type="button" onClick={closeForm} className="mt-6 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-bold hover:bg-red-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300">Done</button>
              </div>
            ) : (
              <form className="space-y-5 pt-5" onSubmit={submitReport}>
                <div className="rounded-xl border border-white/10 bg-white/[0.035] p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-white/65">Selected colleague</p>
                  <p className="mt-1 font-bold text-white">{selected.display_name}</p>
                  <p className="text-sm text-white/55">{selected.position} · {selected.department}</p>
                </div>
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold text-white/85">Concern category <span className="text-red-300">*</span></legend>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {REPORT_CATEGORIES.map(category => {
                      const checked = values.categories.includes(category)
                      return (
                        <label key={category} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${checked ? 'border-red-400/40 bg-red-500/10 text-red-100' : 'border-white/10 bg-white/[0.025] text-white/70 hover:border-white/20'}`}>
                          <input type="checkbox" checked={checked} onChange={event => setValues(old => ({
                            ...old,
                            categories: event.target.checked ? [...old.categories, category] : old.categories.filter(item => item !== category),
                          }))} className="h-4 w-4 accent-red-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300" />
                          {category}
                        </label>
                      )
                    })}
                  </div>
                </fieldset>
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-white/85">Reason <span className="text-red-300">*</span></span>
                  <input value={values.reason} onChange={event => setValues(old => ({ ...old, reason: event.target.value }))} maxLength={200} required autoComplete="off" className="w-full rounded-lg border border-white/12 bg-black/30 px-3.5 py-3 text-sm text-white outline-none transition placeholder:text-white/55 focus:border-red-400/60 focus:ring-2 focus:ring-red-500/20" placeholder="Briefly summarize the concern" />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-white/85">What happened? <span className="text-red-300">*</span></span>
                  <textarea value={values.description} onChange={event => setValues(old => ({ ...old, description: event.target.value }))} maxLength={5000} minLength={10} required rows={5} className="w-full resize-y rounded-lg border border-white/12 bg-black/30 px-3.5 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-white/55 focus:border-red-400/60 focus:ring-2 focus:ring-red-500/20" placeholder="Describe the incident as factually and clearly as you can. Avoid including unrelated sensitive information." />
                  <span className="mt-1 block text-right text-xs text-white/60">{values.description.length}/5000</span>
                </label>
                <label className="block max-w-xs">
                  <span className="mb-2 block text-sm font-semibold text-white/85">Incident date <span className="text-red-300">*</span></span>
                  <input type="date" value={values.incidentDate} max={localDateInputValue()} onChange={event => setValues(old => ({ ...old, incidentDate: event.target.value }))} required className="w-full rounded-lg border border-white/12 bg-black/30 px-3.5 py-3 text-sm text-white outline-none [color-scheme:dark] focus:border-red-400/60 focus:ring-2 focus:ring-red-500/20" />
                </label>
                {formError && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-500/[0.08] px-3.5 py-3 text-sm leading-5 text-red-200">{formError}</p>}
                <div className="flex flex-col-reverse justify-between gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center">
                  <p className="max-w-xs text-xs leading-5 text-white/60">Only the Admin team can view submitted report details.</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={closeForm} disabled={submitting} className="rounded-lg border border-white/15 px-4 py-2.5 text-sm font-semibold text-white/70 transition hover:bg-white/8 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60">Cancel</button>
                    <button type="submit" disabled={submitting} className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300">
                      {submitting ? <><Loader2 className="h-4 w-4 animate-spin" />Submitting…</> : <><Send className="h-4 w-4" />Submit report</>}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
