'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, ChevronLeft, ChevronRight, FileWarning, Loader2, RefreshCw, ShieldCheck } from 'lucide-react'
import { DashboardHeader } from '@/components/dashboard/DashboardHeader'
import { REPORT_CATEGORIES, REPORT_STATUSES, type DirectoryTarget } from '@/lib/employee-reports/core'
import { isAdminEmail } from '@/lib/admin-email'
import { supabase } from '@/lib/supabase'

type Report = {
  id: string
  targetEmployeeId: string
  reportedEmployee: { employeeId: string; name: string; position: string; department: string } | null
  submitterEmail: string
  categories: string[]
  reason: string
  description: string
  incidentDate: string
  status: (typeof REPORT_STATUSES)[number]
  submittedAt: string
  updatedAt: string
}

const pageSize = 25

function displayDate(value: string) {
  const parsed = value.includes('T') ? new Date(value) : new Date(`${value}T00:00:00`)
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString()
}

export default function AdminEmployeeReportsPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [userEmail, setUserEmail] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [authError, setAuthError] = useState('')
  const [filterOptionsError, setFilterOptionsError] = useState('')
  const [filterOptionsLoading, setFilterOptionsLoading] = useState(true)
  const [filterOptionsReloadKey, setFilterOptionsReloadKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reports, setReports] = useState<Report[]>([])
  const [targets, setTargets] = useState<Omit<DirectoryTarget, 'reportable'>[]>([])
  const [employeeFilter, setEmployeeFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [updating, setUpdating] = useState<string | null>(null)
  const [updateError, setUpdateError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    async function checkAdmin() {
      try {
        const [{ data, error: userError }, { data: sessionData, error: sessionError }] = await Promise.all([
          supabase.auth.getUser(),
          supabase.auth.getSession(),
        ])
        if (userError || sessionError) throw new Error('Unable to verify administrator access.')
        const user = data.user
        if (!user?.email || !isAdminEmail(user.email)) {
          if (active) {
            setAuthorized(false)
            setChecking(false)
          }
          return
        }
        if (!sessionData.session?.access_token) {
          router.replace('/login')
          return
        }
        if (active) {
          setUserEmail(user.email)
          setAccessToken(sessionData.session.access_token)
          setAuthorized(true)
          setChecking(false)
        }
      } catch {
        if (active) {
          setAuthError('Administrator access could not be verified. Please sign in again.')
          setChecking(false)
        }
      }
    }
    void checkAdmin()
    return () => { active = false }
  }, [router])

  useEffect(() => {
    if (!authorized || !accessToken) return
    let active = true
    async function loadTargets() {
      try {
        const response = await fetch('/api/employee-reports/targets', {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        })
        if (!response.ok) throw new Error('Employee filter options could not be loaded.')
        const payload = await response.json()
        if (!Array.isArray(payload.targets)) throw new Error('Employee filter options could not be loaded.')
        if (active) setTargets(payload.targets)
      } catch {
        if (active) setFilterOptionsError('Employee filter options could not be loaded. Reports remain available without this filter.')
      } finally {
        if (active) setFilterOptionsLoading(false)
      }
    }
    void loadTargets()
    return () => { active = false }
  }, [authorized, accessToken, filterOptionsReloadKey])

  useEffect(() => {
    if (!authorized || !accessToken) return
    let active = true
    async function loadReports() {
      setLoading(true)
      setLoadError('')
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (employeeFilter) params.set('employee', employeeFilter)
      if (categoryFilter) params.set('category', categoryFilter)
      if (statusFilter) params.set('status', statusFilter)
      try {
        const response = await fetch(`/api/admin/employee-reports?${params}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        })
        const payload = await response.json()
        if (!response.ok) throw new Error(payload?.error?.message || 'Reports could not be loaded.')
        if (active) {
          setReports(Array.isArray(payload.items) ? payload.items : [])
          setTotal(Number.isInteger(payload.total) ? payload.total : 0)
        }
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : 'Reports could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadReports()
    return () => { active = false }
  }, [authorized, accessToken, page, employeeFilter, categoryFilter, statusFilter, reloadKey])

  async function changeStatus(reportId: string, status: Report['status']) {
    setUpdateError('')
    setUpdating(reportId)
    try {
      const response = await fetch(`/api/admin/employee-reports/${reportId}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status }),
        cache: 'no-store',
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload?.error?.message || 'Status update failed.')
      setReports(current => current.map(report => report.id === reportId ? { ...report, status: payload.report.status } : report))
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : 'Status update failed.')
    } finally {
      setUpdating(null)
    }
  }

  if (checking) {
    return <main className="flex min-h-screen items-center justify-center bg-[#080808] text-white"><p className="flex items-center gap-3 text-sm text-white/70"><Loader2 className="h-5 w-5 animate-spin text-red-400" />Verifying Admin access…</p></main>
  }
  if (authError) {
    return <main className="flex min-h-screen items-center justify-center bg-[#080808] px-4 text-white"><section role="alert" className="max-w-lg rounded-2xl border border-red-400/25 bg-[#111] p-6"><h1 className="text-lg font-bold">Access could not be verified</h1><p className="mt-2 text-sm text-white/60">{authError}</p><button type="button" onClick={() => router.replace('/login')} className="mt-5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold hover:bg-red-500">Return to sign in</button></section></main>
  }
  if (!authorized) {
    return <main className="flex min-h-screen items-center justify-center bg-[#080808] px-4 text-white"><section role="alert" className="max-w-lg rounded-2xl border border-red-400/25 bg-[#111] p-6"><ShieldCheck className="h-6 w-6 text-red-300" /><h1 className="mt-3 text-lg font-bold">Admin access required</h1><p className="mt-2 text-sm leading-6 text-white/60">Employee reports contain sensitive information and are restricted to the existing Admin allowlist.</p><button type="button" onClick={() => router.replace('/admin')} className="mt-5 rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/10">Return to dashboard</button></section></main>
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const userName = userEmail.split('@')[0] || 'Admin'

  return (
    <main className="min-h-screen bg-[#080808] text-white">
      <DashboardHeader brandLabel="BRANDNEST / ADMIN" title="Employee Reports" userName={userName} roleLabel="Administrator" showAdminLink />
      <div className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-300/75">Private case review</p>
            <h2 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Employee concern reports</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/55">Review report details submitted through the employee-only reporting channel. Keep case details confidential.</p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-red-400/20 bg-red-500/[0.07] px-3 py-2 text-xs font-semibold text-red-200/80"><ShieldCheck className="h-4 w-4" />Admin-only records</div>
        </div>

        <section aria-label="Report filters" className="mb-5 grid gap-3 rounded-2xl border border-white/10 bg-[#101010] p-4 sm:grid-cols-3">
          <label className="text-xs font-semibold text-white/50">
            Reported employee
            <select value={employeeFilter} onChange={event => { setEmployeeFilter(event.target.value); setPage(1) }} className="mt-1.5 block w-full rounded-lg border border-white/10 bg-[#080808] px-3 py-2.5 text-sm text-white outline-none focus:border-red-400/50">
              <option value="">{filterOptionsLoading ? 'Loading employees…' : filterOptionsError ? 'Employee options unavailable' : 'All employees'}</option>
              {targets.map(target => <option key={target.employee_id} value={target.employee_id}>{target.display_name} · {target.employee_id}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-white/50">
            Category
            <select value={categoryFilter} onChange={event => { setCategoryFilter(event.target.value); setPage(1) }} className="mt-1.5 block w-full rounded-lg border border-white/10 bg-[#080808] px-3 py-2.5 text-sm text-white outline-none focus:border-red-400/50">
              <option value="">All categories</option>
              {REPORT_CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-white/50">
            Status
            <select value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1) }} className="mt-1.5 block w-full rounded-lg border border-white/10 bg-[#080808] px-3 py-2.5 text-sm text-white outline-none focus:border-red-400/50">
              <option value="">All statuses</option>
              {REPORT_STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
        </section>

        {filterOptionsError && (
          <section role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.05] px-4 py-3">
            <p className="flex items-start gap-2 text-sm text-amber-100/85"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />{filterOptionsError}</p>
            <button type="button" onClick={() => { setFilterOptionsLoading(true); setFilterOptionsError(''); setFilterOptionsReloadKey(current => current + 1) }} disabled={filterOptionsLoading} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-white/80 hover:bg-white/10 disabled:opacity-50">
              {filterOptionsLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Retry employee options
            </button>
          </section>
        )}

        {updateError && <p role="alert" className="mb-4 rounded-lg border border-red-400/20 bg-red-500/[0.07] px-4 py-3 text-sm text-red-200">{updateError}</p>}
        {loadError && (
          <section role="alert" className="rounded-2xl border border-amber-300/20 bg-amber-300/[0.05] p-5">
            <div className="flex gap-3"><AlertCircle className="h-5 w-5 shrink-0 text-amber-300" /><div><h3 className="font-semibold">Reports could not be loaded</h3><p className="mt-1 text-sm text-white/60">{loadError}</p></div></div>
            <button type="button" onClick={() => setReloadKey(current => current + 1)} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold hover:bg-white/10"><RefreshCw className="h-4 w-4" />Retry</button>
          </section>
        )}

        {!loadError && loading && <div role="status" className="flex min-h-44 items-center justify-center rounded-2xl border border-white/10 bg-[#101010] text-sm text-white/55"><Loader2 className="mr-3 h-5 w-5 animate-spin text-red-400" />Loading private reports…</div>}
        {!loadError && !loading && reports.length === 0 && (
          <section className="rounded-2xl border border-white/10 bg-[#101010] px-6 py-14 text-center">
            <FileWarning className="mx-auto h-8 w-8 text-white/25" />
            <h3 className="mt-3 font-semibold">No reports match these filters</h3>
            <p className="mt-1 text-sm text-white/45">Try a different filter or check again later.</p>
          </section>
        )}
        {!loadError && !loading && reports.length > 0 && (
          <div className="space-y-3">
            {reports.map(report => (
              <article key={report.id} className="overflow-hidden rounded-2xl border border-white/10 bg-[#101010]">
                <header className="flex flex-col gap-3 border-b border-white/[0.07] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="min-w-0">
                    <p className="font-bold text-white">{report.reportedEmployee?.name || 'Unknown employee'} <span className="font-normal text-white/40">· {report.targetEmployeeId}</span></p>
                    <p className="mt-1 text-xs text-white/45">{report.reportedEmployee?.position} · {report.reportedEmployee?.department}</p>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-white/45">
                    Status
                    <select aria-label={`Status for report ${report.id}`} value={report.status} disabled={updating === report.id} onChange={event => void changeStatus(report.id, event.target.value as Report['status'])} className="rounded-lg border border-white/15 bg-[#080808] px-3 py-2 text-sm font-semibold text-white outline-none focus:border-red-400/50 disabled:opacity-50">
                      {REPORT_STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
                    </select>
                    {updating === report.id && <Loader2 className="h-4 w-4 animate-spin text-red-300" />}
                  </label>
                </header>
                <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
                  <div className="sm:col-span-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-white/40">Categories</p>
                    <div className="mt-2 flex flex-wrap gap-2">{report.categories.map(category => <span key={category} className="rounded-md border border-red-400/20 bg-red-500/[0.07] px-2.5 py-1 text-xs font-semibold text-red-200">{category}</span>)}</div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-white/40">Reason</p>
                    <p className="mt-1 break-words text-sm text-white/85">{report.reason}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-white/40">Submitted by</p>
                    <p className="mt-1 break-all text-sm text-white/85">{report.submitterEmail}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-white/40">Incident details</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-white/75">{report.description}</p>
                  </div>
                  <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-white/[0.07] pt-3 sm:col-span-2">
                    <p className="text-xs text-white/45">Incident date: <span className="text-white/75">{displayDate(report.incidentDate)}</span></p>
                    <p className="text-xs text-white/45">Submitted: <span className="text-white/75">{displayDate(report.submittedAt)}</span></p>
                  </div>
                </div>
              </article>
            ))}
            <nav aria-label="Report pages" className="flex items-center justify-between border-t border-white/10 pt-4">
              <p className="text-xs text-white/45">{total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total} reports</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setPage(current => Math.max(1, current - 1))} disabled={page <= 1} className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-white/75 hover:bg-white/8 disabled:cursor-not-allowed disabled:opacity-35"><ChevronLeft className="h-4 w-4" />Previous</button>
                <span className="self-center px-2 text-xs text-white/45">{page} / {totalPages}</span>
                <button type="button" onClick={() => setPage(current => Math.min(totalPages, current + 1))} disabled={page >= totalPages} className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-white/75 hover:bg-white/8 disabled:cursor-not-allowed disabled:opacity-35">Next<ChevronRight className="h-4 w-4" /></button>
              </div>
            </nav>
          </div>
        )}
      </div>
    </main>
  )
}
