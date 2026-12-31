'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowLeft,
  GraduationCap,
  Loader2,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { DashboardHeader } from '@/components/dashboard/DashboardHeader'
import { isAdminEmail } from '@/lib/roles'
import { supabase } from '@/lib/supabase'

type Application = {
  id: string
  submittedAt: string
  fullName: string
  email: string
  phone: string
  collegeInstitute: string
  educationArea: string
  trainingFocus: string
  attendanceMode: string
  preferredCity: string | null
  goalsNotes: string
  status: string
}

function displayDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export default function InPlantTrainingApplicationsPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [authError, setAuthError] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [applications, setApplications] = useState<Application[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [deletingId, setDeletingId] = useState('')
  const [deleteError, setDeleteError] = useState('')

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
    async function loadApplications() {
      setLoading(true)
      setLoadError('')
      try {
        const response = await fetch('/api/admin/training-enrollments', {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        })
        const payload = await response.json()
        if (!response.ok) throw new Error(payload?.error || 'Applications could not be loaded.')
        if (!Array.isArray(payload.applications)) throw new Error('Applications could not be loaded.')
        if (active) setApplications(payload.applications)
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : 'Applications could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadApplications()
    return () => { active = false }
  }, [authorized, accessToken, reloadKey])

  const filteredApplications = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return applications
    return applications.filter((application) =>
      [
        application.fullName,
        application.email,
        application.phone,
        application.collegeInstitute,
        application.educationArea,
        application.trainingFocus,
        application.attendanceMode,
        application.preferredCity,
        application.goalsNotes,
        application.status,
      ].some((value) => String(value || '').toLowerCase().includes(query)),
    )
  }, [applications, search])

  async function deleteApplication(application: Application) {
    if (!window.confirm(`Delete the training application submitted by ${application.fullName}? This cannot be undone.`)) return

    setDeletingId(application.id)
    setDeleteError('')
    try {
      const response = await fetch(`/api/admin/training-enrollments?id=${encodeURIComponent(application.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload?.error || 'The training application could not be deleted.')
      setApplications((current) => current.filter((item) => item.id !== application.id))
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'The training application could not be deleted.')
    } finally {
      setDeletingId('')
    }
  }

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080808] text-white">
        <p className="flex items-center gap-3 text-sm text-white/70"><Loader2 className="h-5 w-5 animate-spin text-red-400" />Verifying admin access…</p>
      </main>
    )
  }
  if (authError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080808] px-4 text-white">
        <section role="alert" className="max-w-lg rounded-2xl border border-red-400/25 bg-[#111] p-6">
          <h1 className="text-lg font-bold">Access could not be verified</h1>
          <p className="mt-2 text-sm text-white/80">{authError}</p>
          <button type="button" onClick={() => router.replace('/login')} className="mt-5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold hover:bg-red-500">Return to sign in</button>
        </section>
      </main>
    )
  }
  if (!authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080808] px-4 text-white">
        <section role="alert" className="max-w-lg rounded-2xl border border-red-400/25 bg-[#111] p-6">
          <ShieldCheck className="h-6 w-6 text-red-300" />
          <h1 className="mt-3 text-lg font-bold">Admin access required</h1>
          <p className="mt-2 text-sm leading-6 text-white/80">Training applications are restricted to the existing admin allowlist.</p>
          <button type="button" onClick={() => router.replace('/admin')} className="mt-5 rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/10">Return to dashboard</button>
        </section>
      </main>
    )
  }

  const userName = userEmail.split('@')[0] || 'Admin'

  return (
    <main className="min-h-screen bg-[#080808] text-white">
      <DashboardHeader
        brandLabel="BRANDNEST / ADMIN"
        title="In-Plant Training Applications"
        userName={userName}
        roleLabel="Administrator"
        showAdminLink
        onRefresh={() => setReloadKey((value) => value + 1)}
        refreshing={loading}
      />
      <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Link
          href="/admin"
          className="mb-4 inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-white/85 transition hover:border-red-400/50 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to admin
        </Link>
        <section className="mb-5 flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#101010] p-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-300/75">14-day program</p>
            <h2 className="mt-1 text-2xl font-black tracking-tight text-white">Applicant review</h2>
            <p className="mt-1 text-sm text-white/75">{loading ? 'Loading applications…' : `${applications.length} total · fee ₹350`}</p>
          </div>
          <label className="relative block w-full sm:max-w-sm">
            <span className="sr-only">Search applications</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search applicant or focus"
              className="h-11 w-full rounded-lg border border-white/10 bg-black/30 pl-10 pr-3 text-sm text-white outline-none placeholder:text-white/75 focus:border-red-400/70"
            />
          </label>
        </section>

        {deleteError ? (
          <div role="alert" className="mb-5 rounded-xl border border-red-400/35 bg-red-950/30 px-4 py-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-red-100">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
              {deleteError}
            </p>
          </div>
        ) : null}

        {loading ? (
          <div role="status" className="flex min-h-72 items-center justify-center rounded-2xl border border-white/10 bg-[#101010] text-sm text-white/75">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-red-400" />Loading applications…
          </div>
        ) : loadError ? (
          <div role="alert" className="rounded-2xl border border-red-400/25 bg-red-950/20 p-5">
            <div className="flex gap-3"><AlertCircle className="h-5 w-5 shrink-0 text-red-300" /><div><p className="font-semibold text-red-200">Could not load applications</p><p className="mt-1 text-sm text-red-100/85">{loadError}</p></div></div>
            <button type="button" onClick={() => setReloadKey((value) => value + 1)} className="mt-4 rounded-lg border border-red-300/30 px-3 py-2 text-sm font-semibold text-red-100 hover:bg-red-400/10">Retry</button>
          </div>
        ) : filteredApplications.length === 0 ? (
          <section className="flex min-h-72 flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#101010] px-4 text-center">
            <GraduationCap className="h-8 w-8 text-white/70" />
            <p className="mt-3 font-semibold text-white">{applications.length === 0 ? 'No training applications yet' : 'No applications match your search'}</p>
            <p className="mt-1 text-sm text-white/75">{applications.length === 0 ? 'New submissions will appear here.' : 'Try another name, city, or focus.'}</p>
          </section>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-2xl border border-white/10 md:block">
              <table className="w-full min-w-[1180px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-white/10 text-[0.68rem] uppercase tracking-[0.12em] text-white/75">
                    <th className="px-5 py-3 font-bold">Applicant</th>
                    <th className="px-5 py-3 font-bold">Education</th>
                    <th className="px-5 py-3 font-bold">Focus</th>
                    <th className="px-5 py-3 font-bold">Mode / city</th>
                    <th className="px-5 py-3 font-bold">Notes</th>
                    <th className="px-5 py-3 font-bold">Submitted</th>
                    <th className="px-5 py-3 font-bold">Status</th>
                    <th className="px-5 py-3 text-right font-bold"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredApplications.map((application) => (
                    <tr key={application.id} className="border-b border-white/[0.07] last:border-0 hover:bg-white/[0.025]">
                      <td className="px-5 py-4"><p className="font-semibold text-white">{application.fullName}</p><p className="mt-1 break-all text-sm text-white/80">{application.email}</p><p className="mt-1 text-xs text-white/75">{application.phone}</p></td>
                      <td className="max-w-[220px] px-5 py-4"><p className="text-sm text-white/85">{application.collegeInstitute}</p><p className="mt-1 text-xs text-white/75">{application.educationArea}</p></td>
                      <td className="px-5 py-4 text-sm text-white/85">{application.trainingFocus}</td>
                      <td className="px-5 py-4"><p className="text-sm text-white/85">{application.attendanceMode}</p><p className="mt-1 text-xs text-white/75">{application.preferredCity || 'City not provided'}</p></td>
                      <td className="max-w-[260px] px-5 py-4 text-sm leading-5 text-white/80">{application.goalsNotes || '—'}</td>
                      <td className="px-5 py-4 text-sm text-white/80">{displayDate(application.submittedAt)}</td>
                      <td className="px-5 py-4"><span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${application.status === 'New' ? 'border-red-400/25 bg-red-500/10 text-red-100' : 'border-white/20 bg-white/[0.06] text-white/80'}`}>{application.status}</span></td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => void deleteApplication(application)}
                          disabled={Boolean(deletingId)}
                          aria-label={`Delete training application from ${application.fullName}`}
                          className="inline-flex h-9 items-center gap-2 rounded-lg border border-red-400/30 px-3 text-sm font-semibold text-red-200 transition hover:border-red-300/60 hover:bg-red-500/10 disabled:cursor-wait disabled:opacity-60"
                        >
                          {deletingId === application.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/10 md:hidden">
              {filteredApplications.map((application) => (
                <article key={application.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="font-semibold text-white">{application.fullName}</p><p className="mt-1 break-all text-sm text-white/80">{application.email}</p></div>
                    <span className="shrink-0 rounded-full border border-red-400/25 bg-red-500/10 px-2 py-1 text-[0.68rem] font-semibold text-red-200">{application.status}</span>
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                    <div><dt className="text-white/75">Phone</dt><dd className="mt-1 text-white/85">{application.phone}</dd></div>
                    <div><dt className="text-white/75">Submitted</dt><dd className="mt-1 text-white/85">{displayDate(application.submittedAt)}</dd></div>
                    <div className="col-span-2"><dt className="text-white/75">Institute / education</dt><dd className="mt-1 text-white/85">{application.collegeInstitute} · {application.educationArea}</dd></div>
                    <div><dt className="text-white/75">Focus</dt><dd className="mt-1 text-white/85">{application.trainingFocus}</dd></div>
                    <div><dt className="text-white/75">Mode / city</dt><dd className="mt-1 text-white/85">{application.attendanceMode} · {application.preferredCity || 'City not provided'}</dd></div>
                    <div className="col-span-2"><dt className="text-white/75">Notes</dt><dd className="mt-1 whitespace-pre-wrap text-white/85">{application.goalsNotes || '—'}</dd></div>
                  </dl>
                  <button
                    type="button"
                    onClick={() => void deleteApplication(application)}
                    disabled={Boolean(deletingId)}
                    aria-label={`Delete training application from ${application.fullName}`}
                    className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-red-400/35 text-sm font-semibold text-red-200 transition hover:border-red-300/60 hover:bg-red-500/10 disabled:cursor-wait disabled:opacity-60"
                  >
                    {deletingId === application.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                    Delete application
                  </button>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  )
}
