'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, GraduationCap, Loader2, Search, ShieldCheck } from 'lucide-react'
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
  city: string | null
  goalsNotes: string
  status: string
}

function displayDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date)
}

export default function InternshipApplicationsPage() {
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
          if (active) { setAuthorized(false); setChecking(false) }
          return
        }
        if (!sessionData.session?.access_token) { router.replace('/login'); return }
        if (active) {
          setUserEmail(user.email)
          setAccessToken(sessionData.session.access_token)
          setAuthorized(true)
          setChecking(false)
        }
      } catch {
        if (active) { setAuthError('Administrator access could not be verified. Please sign in again.'); setChecking(false) }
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
        const response = await fetch('/api/admin/internship-applications', { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' })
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

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return applications
    return applications.filter((item) => [item.fullName, item.email, item.phone, item.collegeInstitute, item.educationArea, item.city, item.goalsNotes, item.status].some((value) => String(value || '').toLowerCase().includes(query)))
  }, [applications, search])

  if (checking) return <main className="flex min-h-screen items-center justify-center bg-[#080808] text-white"><p className="flex items-center gap-3 text-sm text-white/70"><Loader2 className="h-5 w-5 animate-spin text-red-400" />Verifying admin access…</p></main>
  if (authError) return <main className="flex min-h-screen items-center justify-center bg-[#080808] px-4 text-white"><section role="alert" className="max-w-lg border border-red-400/25 bg-[#111] p-6"><h1 className="text-lg font-bold">Access could not be verified</h1><p className="mt-2 text-sm text-white/60">{authError}</p><button type="button" onClick={() => router.replace('/login')} className="mt-5 bg-red-600 px-4 py-2 text-sm font-semibold">Return to sign in</button></section></main>
  if (!authorized) return <main className="flex min-h-screen items-center justify-center bg-[#080808] px-4 text-white"><section role="alert" className="max-w-lg border border-red-400/25 bg-[#111] p-6"><ShieldCheck className="h-6 w-6 text-red-300" /><h1 className="mt-3 text-lg font-bold">Admin access required</h1><p className="mt-2 text-sm leading-6 text-white/60">Internship applications are restricted to the existing admin allowlist.</p><button type="button" onClick={() => router.replace('/admin')} className="mt-5 border border-white/15 px-4 py-2 text-sm font-semibold">Return to dashboard</button></section></main>

  const userName = userEmail.split('@')[0] || 'Admin'
  return (
    <main className="min-h-screen bg-[#080808] text-white">
      <DashboardHeader brandLabel="BRANDNEST / ADMIN" title="Internship Applications" userName={userName} roleLabel="Administrator" showAdminLink onRefresh={() => setReloadKey((value) => value + 1)} refreshing={loading} />
      <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <section className="mb-5 flex flex-col gap-4 border border-white/10 bg-[#101010] p-4 sm:flex-row sm:items-end sm:justify-between">
          <div><p className="text-xs font-bold uppercase tracking-[0.2em] text-red-300/75">Two-month program</p><h2 className="mt-1 text-2xl font-black tracking-tight">Applicant review</h2><p className="mt-1 text-sm text-white/50">{loading ? 'Loading applications…' : `${applications.length} total · fee ₹1,200`}</p></div>
          <label className="relative block w-full sm:max-w-sm"><span className="sr-only">Search applications</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search applicant or institution" className="h-11 w-full border border-white/10 bg-black/30 pl-10 pr-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-red-400/70" /></label>
        </section>
        {loading ? (
          <div role="status" className="flex min-h-72 items-center justify-center border border-white/10 bg-[#101010] text-sm text-white/55"><Loader2 className="mr-2 h-5 w-5 animate-spin text-red-400" />Loading applications…</div>
        ) : loadError ? (
          <div role="alert" className="border border-red-400/25 bg-red-950/20 p-5"><div className="flex gap-3"><AlertCircle className="h-5 w-5 shrink-0 text-red-300" /><div><p className="font-semibold text-red-200">Could not load applications</p><p className="mt-1 text-sm text-red-100/60">{loadError}</p></div></div></div>
        ) : filtered.length === 0 ? (
          <section className="flex min-h-72 flex-col items-center justify-center border border-white/10 bg-[#101010] px-4 text-center"><GraduationCap className="h-8 w-8 text-white/25" /><p className="mt-3 font-semibold">{applications.length === 0 ? 'No internship applications yet' : 'No applications match your search'}</p></section>
        ) : (
          <div className="overflow-x-auto border border-white/10">
            <table className="w-full min-w-[1080px] border-collapse text-left">
              <thead><tr className="border-b border-white/10 text-[0.68rem] uppercase tracking-[0.12em] text-white/40"><th className="px-5 py-3">Applicant</th><th className="px-5 py-3">Education</th><th className="px-5 py-3">City</th><th className="px-5 py-3">Goals</th><th className="px-5 py-3">Submitted</th><th className="px-5 py-3">Status</th></tr></thead>
              <tbody>{filtered.map((item) => <tr key={item.id} className="border-b border-white/[0.07] last:border-0 hover:bg-white/[0.025]"><td className="px-5 py-4"><p className="font-semibold">{item.fullName}</p><p className="mt-1 break-all text-sm text-white/50">{item.email}</p><p className="mt-1 text-xs text-white/45">{item.phone}</p></td><td className="max-w-[250px] px-5 py-4"><p className="text-sm text-white/75">{item.collegeInstitute}</p><p className="mt-1 text-xs text-white/45">{item.educationArea}</p></td><td className="px-5 py-4 text-sm text-white/65">{item.city || 'Not provided'}</td><td className="max-w-[300px] px-5 py-4 text-sm leading-5 text-white/60">{item.goalsNotes || '—'}</td><td className="px-5 py-4 text-sm text-white/65">{displayDate(item.submittedAt)}</td><td className="px-5 py-4"><span className="border border-red-400/25 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-200">{item.status}</span></td></tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  )
}
