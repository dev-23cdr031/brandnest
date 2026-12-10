'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  ClipboardList,
  Loader2,
  LogIn,
  LayoutDashboard,
  RefreshCw,
  Ticket,
  UserRound,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { isAdminEmail } from '@/lib/roles'
import { StatusBadge } from '@/components/dashboard'

type Ticket = {
  id: string
  title: string
  description: string
  category: 'Backend Work' | 'Bug' | 'Feature Request' | 'Other'
  priority: 'Low' | 'Medium' | 'High' | 'Urgent'
  status: 'Open' | 'In Progress' | 'Resolved' | 'Closed'
  raised_by_email: string
  raised_by_name: string
  assigned_to: string | null
  admin_response: string | null
  resolved_at: string | null
  created_at: string
  updated_at: string
}

const statusOptions: Ticket['status'][] = [
  'Open',
  'In Progress',
  'Resolved',
  'Closed',
]

function isTicketStatus(status: string): status is Ticket['status'] {
  return statusOptions.some((option) => option === status)
}

const priorityStyles: Record<Ticket['priority'], string> = {
  Low: 'bg-blue-500/10 text-blue-300 border-blue-400/30',
  Medium: 'bg-amber-500/10 text-amber-300 border-amber-400/30',
  High: 'bg-orange-500/10 text-orange-300 border-orange-400/30',
  Urgent: 'bg-red-500/10 text-red-300 border-red-400/30',
}

function formatDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export default function AdminTicketsPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [userName, setUserName] = useState('')
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const checkAuth = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user || !isAdminEmail(user.email)) {
        router.replace('/login')
        return
      }

      setUserName(
        (user.user_metadata?.full_name as string) ||
          user.email?.split('@')[0] ||
          'Admin',
      )
      setAuthorized(true)
      setChecking(false)
    }

    checkAuth()
  }, [router])

  const loadTickets = async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('support_tickets')
      .select('*')
      .order('created_at', { ascending: false })

    if (!error && data) {
      setTickets(data as Ticket[])
    } else if (error) {
      setError(`Failed to load tickets: ${error.message}`)
    }
    setLoading(false)
  }

  useEffect(() => {
    if (!authorized) return
    let cancelled = false
    ;(async () => {
      await loadTickets()
      if (!cancelled) setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [authorized])

  const handleUpdateTicket = async <
    Field extends 'status' | 'assigned_to' | 'admin_response',
  >(
    ticket: Ticket,
    field: Field,
    value: Ticket[Field],
  ) => {
    setSaving(true)
    setError('')
    setMessage('')

    const updatedAt = new Date().toISOString()
    const update: Record<string, unknown> = { [field]: value, updated_at: updatedAt }

    if (field === 'status' && value === 'Resolved') {
      update.resolved_at = updatedAt
    }

    const { error } = await supabase
      .from('support_tickets')
      .update(update)
      .eq('id', ticket.id)

    setSaving(false)
    if (error) {
      setError(`Failed to update ticket: ${error.message}`)
      return
    }

    setMessage(`Ticket "${ticket.title}" updated`)
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticket.id ? { ...t, [field]: value, updated_at: updatedAt } : t,
      ),
    )
  }

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-white">
        <div className="flex items-center gap-3 text-white/70">
          <Loader2 className="h-6 w-6 animate-spin text-red-400" />
          Verifying admin access...
        </div>
      </main>
    )
  }

  if (!authorized) return null

  const openTickets = tickets.filter((t) => t.status === 'Open').length
  const inProgressTickets = tickets.filter(
    (t) => t.status === 'In Progress',
  ).length
  const resolvedTickets = tickets.filter((t) => t.status === 'Resolved').length

  return (
    <main className="min-h-screen bg-[#0a0a0a] text-white">
      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0a0a0a]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Image
              src="/brandnest-logo.png"
              alt="Brandnest logo"
              width={44}
              height={44}
              className="h-11 w-11 rounded-full object-cover shadow-[0_0_30px_rgba(220,38,38,0.35)]"
            />
            <div>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.3em] text-red-400">
                Brandnest Admin
              </p>
              <h1 className="text-xl font-black leading-tight text-white">
                Support Tickets
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10"
            >
              <LayoutDashboard className="h-4 w-4" />
              Dashboard
            </Link>
            <button
              type="button"
              onClick={() => loadTickets()}
              disabled={loading}
              aria-label="Refresh"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10 disabled:opacity-50 sm:px-4"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10"
            >
              <LogIn className="h-4 w-4" />
              Logout
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Welcome banner */}
        <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-r from-red-950/60 via-[#0a0a0a] to-red-950/40 p-8">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_0%,rgba(220,38,38,0.18),transparent_50%)]" />
          <div className="relative">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-red-300">
              Admin Ticket Desk
            </p>
            <h2 className="mt-2 text-3xl font-black text-white sm:text-4xl">
              Raised Tickets
            </h2>
            <p className="mt-2 max-w-2xl text-white/70">
              View and manage tickets raised by full stack developers. Update
              status, assign owners, and add responses.
            </p>
          </div>
        </section>

        {/* Stats */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl text-blue-400 bg-blue-500/10">
              <ClipboardList className="h-5 w-5" />
            </div>
            <p className="mt-4 text-3xl font-black text-white">{tickets.length}</p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-white/70">
              Total Tickets
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl text-blue-400 bg-blue-500/10">
              <Ticket className="h-5 w-5" />
            </div>
            <p className="mt-4 text-3xl font-black text-white">{openTickets}</p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-white/70">
              Open
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl text-amber-400 bg-amber-500/10">
              <ArrowLeft className="h-5 w-5" />
            </div>
            <p className="mt-4 text-3xl font-black text-white">{inProgressTickets}</p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-white/70">
              In Progress
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl text-emerald-400 bg-emerald-500/10">
              <Ticket className="h-5 w-5" />
            </div>
            <p className="mt-4 text-3xl font-black text-white">{resolvedTickets}</p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-white/70">
              Resolved
            </p>
          </div>
        </div>

        {message && (
          <p className="mt-6 rounded-xl border border-green-400/30 bg-green-500/10 px-4 py-3 text-sm text-green-200">
            {message}
          </p>
        )}
        {error && (
          <p className="mt-6 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </p>
        )}

        {/* Tickets List */}
        <section className="mt-10">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ClipboardList className="h-5 w-5 text-red-400" />
              <h2 className="text-xl font-black text-white">All Raised Tickets</h2>
            </div>
            <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/80">
              {tickets.length} total
            </span>
          </div>

          {loading ? (
            <div className="mt-6 flex items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] py-20 text-white/60">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-red-400" />
              Loading tickets...
            </div>
          ) : tickets.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] py-20 text-center">
              <Ticket className="mx-auto h-10 w-10 text-white/30" />
              <p className="mt-4 text-lg font-semibold text-white/70">
                No tickets raised yet
              </p>
              <p className="mt-1 text-sm text-white/50">
                Tickets raised by developers will appear here.
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              {tickets.map((ticket) => (
                <article
                  key={ticket.id}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-white/20"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <h3 className="text-lg font-bold text-white">
                          {ticket.title}
                        </h3>
                        <StatusBadge status={ticket.status} />
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${priorityStyles[ticket.priority]}`}
                        >
                          {ticket.priority}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/80">
                        <span className="inline-flex items-center gap-1.5">
                          <UserRound className="h-3.5 w-3.5 text-red-400" />
                          {ticket.raised_by_name} ({ticket.raised_by_email})
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3.5 w-3.5 text-white/50">
                            <Ticket className="h-3.5 w-3.5" />
                          </span>
                          {ticket.category}
                        </span>
                        <span className="text-white/50">
                          Raised {formatDate(ticket.created_at)}
                        </span>
                      </div>
                      {ticket.description && (
                        <p className="mt-3 rounded-xl border border-white/5 bg-black/25 px-4 py-3 text-sm leading-6 text-white/85">
                          {ticket.description}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
                          Status
                        </label>
                        <select
                          value={ticket.status}
                          onChange={(e) => {
                            const status = e.target.value
                            if (isTicketStatus(status)) {
                              handleUpdateTicket(ticket, 'status', status)
                            }
                          }}
                          disabled={saving}
                          className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none transition focus:border-red-400"
                        >
                          {statusOptions.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
                          Assigned To
                        </label>
                        <input
                          type="text"
                          value={ticket.assigned_to ?? ''}
                          onChange={(e) =>
                            handleUpdateTicket(
                              ticket,
                              'assigned_to',
                              e.target.value || null,
                            )
                          }
                          disabled={saving}
                          placeholder="admin email or name"
                          className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-red-400 w-full sm:w-48"
                        />
                      </div>
                      {ticket.admin_response ? (
                        <div className="bg-[#1a1a1a]/50 rounded-xl border border-white/5 p-3 max-w-xs text-sm text-white/80">
                          <p className="font-semibold text-white mb-1">
                            Admin Response:
                          </p>
                          <p>{ticket.admin_response}</p>
                          {ticket.resolved_at && (
                            <p className="mt-1 text-xs text-white/50">
                              Resolved on {formatDate(ticket.resolved_at)}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <label className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
                            Response
                          </label>
                          <textarea
                            value={ticket.admin_response ?? ''}
                            onChange={(e) =>
                              handleUpdateTicket(
                                ticket,
                                'admin_response',
                                e.target.value || null,
                              )
                            }
                            disabled={saving}
                            rows={2}
                            placeholder="Add a response or resolution note..."
                            className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-red-400 w-full sm:w-48"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}

