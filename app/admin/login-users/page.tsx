'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { isAdminEmail } from '@/lib/roles'

type LoginUser = {
  id: string
  name: string
  email: string
  phone: string
  createdAt: string
  lastLoginAt: string | null
  verified: boolean
}

type Metrics = {
  total: number
  loggedIn: number
  neverLoggedIn: number
}

function formatDate(value: string | null) {
  if (!value) return 'Never logged in'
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

export default function LoginUsersPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [authError, setAuthError] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [users, setUsers] = useState<LoginUser[]>([])
  const [metrics, setMetrics] = useState<Metrics>({ total: 0, loggedIn: 0, neverLoggedIn: 0 })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [loginFilter, setLoginFilter] = useState<'all' | 'logged-in' | 'never'>('all')
  const [verificationFilter, setVerificationFilter] = useState<'all' | 'verified' | 'unverified'>('all')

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
    async function loadUsers() {
      setLoading(true)
      setLoadError('')
      try {
        const response = await fetch('/api/admin/login-users', {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        })
        const payload = await response.json()
        if (!response.ok) throw new Error(payload?.error || 'Login users could not be loaded.')
        if (!Array.isArray(payload.users) || !payload.metrics) throw new Error('Login users could not be loaded.')
        if (active) {
          setUsers(payload.users)
          setMetrics(payload.metrics)
        }
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : 'Login users could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadUsers()
    return () => { active = false }
  }, [authorized, accessToken, reloadKey])

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase()
    return users.filter((user) => {
      const matchesSearch = !query || [user.name, user.email, user.phone].some((value) =>
        value.toLowerCase().includes(query),
      )
      const matchesLogin =
        loginFilter === 'all' ||
        (loginFilter === 'logged-in' && Boolean(user.lastLoginAt)) ||
        (loginFilter === 'never' && !user.lastLoginAt)
      const matchesVerification =
        verificationFilter === 'all' ||
        (verificationFilter === 'verified' && user.verified) ||
        (verificationFilter === 'unverified' && !user.verified)
      return matchesSearch && matchesLogin && matchesVerification
    })
  }, [users, search, loginFilter, verificationFilter])

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-white">
        <p className="flex items-center gap-3 text-sm text-white/70">
          <Loader2 className="h-5 w-5 animate-spin text-red-400" />
          Verifying admin access…
        </p>
      </main>
    )
  }

  if (authError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] px-4 text-white">
        <section role="alert" className="max-w-lg rounded-2xl border border-red-400/25 bg-[#111] p-6">
          <h1 className="text-lg font-bold">Access could not be verified</h1>
          <p className="mt-2 text-sm text-white/60">{authError}</p>
          <button type="button" onClick={() => router.replace('/login')} className="mt-5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold hover:bg-red-500">
            Return to sign in
          </button>
        </section>
      </main>
    )
  }

  if (!authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] px-4 text-white">
        <section role="alert" className="max-w-lg rounded-2xl border border-red-400/25 bg-[#111] p-6">
          <ShieldCheck className="h-6 w-6 text-red-300" />
          <h1 className="mt-3 text-lg font-bold">Admin access required</h1>
          <p className="mt-2 text-sm leading-6 text-white/60">Customer account information is restricted to the existing admin allowlist.</p>
          <button type="button" onClick={() => router.replace('/admin')} className="mt-5 rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/10">
            Return to dashboard
          </button>
        </section>
      </main>
    )
  }

  const metricCards = [
    { label: 'Registered users', value: metrics.total, icon: Users, tone: 'text-red-300' },
    { label: 'Have logged in', value: metrics.loggedIn, icon: UserCheck, tone: 'text-emerald-300' },
    { label: 'Never logged in', value: metrics.neverLoggedIn, icon: UserMinus, tone: 'text-amber-300' },
  ]

  return (
    <main className="min-h-screen bg-[#0a0a0a] text-white">
      <header className="border-b border-white/10 bg-[#0a0a0a]/95">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <p className="text-[0.65rem] font-bold uppercase tracking-[0.24em] text-red-400">Brandnest Admin</p>
            <h1 className="mt-1 truncate text-xl font-bold sm:text-2xl">Login Users</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              disabled={loading}
              aria-label="Refresh login users"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-3 text-sm font-semibold text-white/75 transition hover:bg-white/10 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <Link
              href="/admin"
              aria-label="Back to dashboard"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-sm font-semibold text-white/75 transition hover:bg-white/10"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <section aria-label="Account metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {metricCards.map(({ label, value, icon: Icon, tone }) => (
            <article key={label} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.035] px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/70">{label}</p>
                <p className="mt-2 text-3xl font-bold tabular-nums text-white">{loading ? '—' : value}</p>
              </div>
              <Icon className={`h-5 w-5 ${tone}`} aria-hidden="true" />
            </article>
          ))}
        </section>

        <section className="mt-5 rounded-xl border border-white/10 bg-white/[0.025]" aria-label="Login users">
          <div className="flex flex-col gap-3 border-b border-white/10 p-4 lg:flex-row lg:items-center lg:justify-between">
            <label className="relative block w-full lg:max-w-sm">
              <span className="sr-only">Search users</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/60" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, email or phone"
                className="h-10 w-full rounded-lg border border-white/10 bg-black/30 pl-10 pr-3 text-sm text-white outline-none placeholder:text-white/55 focus:border-red-400/70"
              />
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="flex items-center gap-2 text-xs font-semibold text-white/70">
                <span>Login</span>
                <select
                  value={loginFilter}
                  onChange={(event) => setLoginFilter(event.target.value as typeof loginFilter)}
                  className="h-10 rounded-lg border border-white/10 bg-[#111] px-3 text-sm text-white outline-none focus:border-red-400/70"
                >
                  <option value="all">All users</option>
                  <option value="logged-in">Has logged in</option>
                  <option value="never">Never logged in</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-white/70">
                <span>Status</span>
                <select
                  value={verificationFilter}
                  onChange={(event) => setVerificationFilter(event.target.value as typeof verificationFilter)}
                  className="h-10 rounded-lg border border-white/10 bg-[#111] px-3 text-sm text-white outline-none focus:border-red-400/70"
                >
                  <option value="all">All statuses</option>
                  <option value="verified">Verified</option>
                  <option value="unverified">Unverified</option>
                </select>
              </label>
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-72 items-center justify-center text-sm text-white/65">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-red-400" />
              Loading accounts…
            </div>
          ) : loadError ? (
            <div role="alert" className="m-4 rounded-xl border border-red-400/25 bg-red-950/20 p-5">
              <p className="font-semibold text-red-200">Could not load login users</p>
              <p className="mt-1 text-sm text-red-100/60">{loadError}</p>
              <button type="button" onClick={() => setReloadKey((value) => value + 1)} className="mt-4 rounded-lg border border-red-300/30 px-3 py-2 text-sm font-semibold text-red-100 hover:bg-red-400/10">
                Retry
              </button>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="flex min-h-72 flex-col items-center justify-center px-4 text-center">
              <Users className="h-8 w-8 text-white/25" />
              <p className="mt-3 font-semibold text-white">
                {users.length === 0 ? 'No registered login users' : 'No users match the current filters'}
              </p>
              <p className="mt-1 text-sm text-white/65">
                {users.length === 0 ? 'New customer accounts will appear here.' : 'Clear or change the search and filters.'}
              </p>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[760px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-white/10 text-[0.68rem] uppercase tracking-[0.12em] text-white/70">
                      <th className="px-5 py-3 font-bold">User</th>
                      <th className="px-5 py-3 font-bold">Phone</th>
                      <th className="px-5 py-3 font-bold">Registered</th>
                      <th className="px-5 py-3 font-bold">Last login</th>
                      <th className="px-5 py-3 font-bold">Verification</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((user) => (
                      <tr key={user.id} className="border-b border-white/[0.07] last:border-0 hover:bg-white/[0.025]">
                        <td className="px-5 py-4">
                          <p className="font-semibold text-white">{user.name}</p>
                          <p className="mt-1 text-sm text-white/65">{user.email || 'No email'}</p>
                        </td>
                        <td className="px-5 py-4 text-sm text-white/75">{user.phone || '—'}</td>
                        <td className="px-5 py-4 text-sm text-white/75">{formatDate(user.createdAt)}</td>
                        <td className={`px-5 py-4 text-sm ${user.lastLoginAt ? 'text-white/75' : 'text-amber-200/80'}`}>
                          {formatDate(user.lastLoginAt)}
                        </td>
                        <td className="px-5 py-4">
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${user.verified ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300' : 'border-white/10 bg-white/[0.04] text-white/70'}`}>
                            {user.verified && <CheckCircle2 className="h-3.5 w-3.5" />}
                            {user.verified ? 'Verified' : 'Unverified'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-white/[0.07] md:hidden">
                {filteredUsers.map((user) => (
                  <article key={user.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-white">{user.name}</p>
                        <p className="mt-1 break-all text-sm text-white/65">{user.email || 'No email'}</p>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-1 text-[0.68rem] font-semibold ${user.verified ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300' : 'border-white/10 bg-white/[0.04] text-white/70'}`}>
                        {user.verified ? 'Verified' : 'Unverified'}
                      </span>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                      <div><dt className="text-white/60">Phone</dt><dd className="mt-1 text-white/80">{user.phone || '—'}</dd></div>
                      <div><dt className="text-white/60">Registered</dt><dd className="mt-1 text-white/80">{formatDate(user.createdAt)}</dd></div>
                      <div className="col-span-2"><dt className="text-white/60">Last login</dt><dd className={`mt-1 ${user.lastLoginAt ? 'text-white/80' : 'text-amber-200/80'}`}>{formatDate(user.lastLoginAt)}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
