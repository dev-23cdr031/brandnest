'use client'

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  ClipboardList,
  Loader2,
  Plus,
  Ticket,
  UserRound,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { isDeveloperEmail } from '@/lib/developers'
import {
  DashboardShell,
  DashboardHeader,
  StatCard,
  EmptyState,
  LoadingState,
  StatusBadge,
} from '@/components/dashboard'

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

const categoryOptions: { value: Ticket['category']; label: string }[] = [
  { value: 'Backend Work', label: 'Backend Work' },
  { value: 'Bug', label: 'Bug / Issue' },
  { value: 'Feature Request', label: 'Feature Request' },
  { value: 'Other', label: 'Other' },
]

const priorityOptions: { value: Ticket['priority']; label: string }[] = [
  { value: 'Low', label: 'Low' },
  { value: 'Medium', label: 'Medium' },
  { value: 'High', label: 'High' },
  { value: 'Urgent', label: 'Urgent' },
]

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

export default function DeveloperTicketsPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [userName, setUserName] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [loading, setLoading] = useState(true)
  const [raising, setRaising] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [ticketForm, setTicketForm] = useState<{
    title: string
    description: string
    category: Ticket['category']
    priority: Ticket['priority']
  }>({
    title: '',
    description: '',
    category: 'Backend Work',
    priority: 'Medium',
  })

  useEffect(() => {
    const checkAuth = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user || !isDeveloperEmail(user.email)) {
        router.replace('/login')
        return
      }

      setUserName(
        (user.user_metadata?.full_name as string) ||
          user.email?.split('@')[0] ||
          'Developer',
      )
      setUserEmail(user.email?.toLowerCase() || '')
      setAuthorized(true)
      setChecking(false)
    }

    checkAuth()
  }, [router])

  const loadTickets = async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user?.email) return

    setLoading(true)
    const { data, error } = await supabase
      .from('support_tickets')
      .select('*')
      .order('created_at', { ascending: false })

    if (!error && data) {
      setTickets(data as Ticket[])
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

  const handleRaiseTicket = async (e: FormEvent) => {
    e.preventDefault()
    setRaising(true)
    setError('')
    setMessage('')

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user?.email) {
      setError('Unable to identify your account. Please log in again.')
      setRaising(false)
      return
    }

    const { error } = await supabase.from('support_tickets').insert({
      title: ticketForm.title.trim(),
      description: ticketForm.description.trim(),
      category: ticketForm.category,
      priority: ticketForm.priority,
      status: 'Open',
      raised_by_email: user.email.toLowerCase(),
      raised_by_name:
        (user.user_metadata?.full_name as string) ||
        user.email?.split('@')[0] ||
        'Developer',
    })

    setRaising(false)
    if (error) {
      setError(`Failed to raise ticket: ${error.message}`)
      return
    }

    setMessage(`Ticket "${ticketForm.title}" raised successfully`)
    setTicketForm({
      title: '',
      description: '',
      category: 'Backend Work',
      priority: 'Medium',
    })
    await loadTickets()
  }

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-white">
        <div className="flex items-center gap-3 text-white/70">
          <Loader2 className="h-6 w-6 animate-spin text-red-400" />
          Verifying developer access...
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

  const statCards = [
    {
      label: 'Total Tickets',
      value: tickets.length,
      icon: ClipboardList,
      accent: 'text-blue-400 bg-blue-500/10',
    },
    {
      label: 'Open',
      value: openTickets,
      icon: Ticket,
      accent: 'text-blue-400 bg-blue-500/10',
    },
    {
      label: 'In Progress',
      value: inProgressTickets,
      icon: ArrowLeft,
      accent: 'text-amber-400 bg-amber-500/10',
    },
    {
      label: 'Resolved',
      value: resolvedTickets,
      icon: Ticket,
      accent: 'text-emerald-400 bg-emerald-500/10',
    },
  ]

  return (
    <DashboardShell>
      <DashboardHeader
        brandLabel="Brandnest Developer"
        title="Raise a Ticket"
        userName={userName}
        roleLabel="Full Stack Developer"
        onRefresh={() => loadTickets()}
        refreshing={loading}
        extraActions={
          <Link
            href="/developer"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10 sm:px-4"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back to Dashboard</span>
          </Link>
        }
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Stats */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {statCards.map(({ label, value, icon: Icon, accent }) => (
            <StatCard key={label} label={label} value={value} icon={Icon} accent={accent} />
          ))}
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

        {/* Raise Ticket Form */}
        <section className="mt-8 rounded-3xl border border-white/10 bg-white/[0.04] p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-6">
            <Ticket className="h-5 w-5 text-red-400" />
            <h2 className="text-xl font-black text-white">Raise a New Ticket</h2>
          </div>

          <form onSubmit={handleRaiseTicket} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="text-sm font-semibold text-white/75 block mb-1.5">
                Ticket Title *
              </span>
              <input
                required
                type="text"
                value={ticketForm.title}
                onChange={(e) =>
                  setTicketForm((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="e.g. API endpoint returning 500"
                className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-red-400"
              />
            </label>
            <label className="block sm:col-span-2 lg:col-span-2">
              <span className="text-sm font-semibold text-white/75 block mb-1.5">
                Description *
              </span>
              <textarea
                required
                rows={4}
                value={ticketForm.description}
                onChange={(e) =>
                  setTicketForm((prev) => ({
                    ...prev,
                    description: e.target.value,
                  }))
                }
                placeholder="Describe the backend work, bug, or issue in detail..."
                className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-red-400"
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-white/75 block mb-1.5">
                Category
              </span>
              <select
                value={ticketForm.category}
                onChange={(e) =>
                  setTicketForm((prev) => ({
                    ...prev,
                    category: e.target.value as Ticket['category'],
                  }))
                }
                className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition focus:border-red-400"
              >
                {categoryOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-white/75 block mb-1.5">
                Priority
              </span>
              <select
                value={ticketForm.priority}
                onChange={(e) =>
                  setTicketForm((prev) => ({
                    ...prev,
                    priority: e.target.value as Ticket['priority'],
                  }))
                }
                className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition focus:border-red-400"
              >
                {priorityOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={raising}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-red-500 px-6 py-3 font-bold text-white shadow-[0_20px_60px_rgba(220,38,38,0.3)] transition hover:from-red-500 hover:to-red-400 disabled:opacity-60"
              >
                {raising ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {raising ? 'Raising...' : 'Raise Ticket'}
              </button>
            </label>
          </form>
        </section>

        {/* Tickets List */}
        <section className="mt-10">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ClipboardList className="h-5 w-5 text-red-400" />
              <h2 className="text-xl font-black text-white">All Tickets</h2>
            </div>
            <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/80">
              {tickets.length} total
            </span>
          </div>

          {loading ? (
            <LoadingState label="Loading tickets..." />
          ) : tickets.length === 0 ? (
            <EmptyState
              icon={Ticket}
              title="No tickets yet"
              description="Tickets you raise will appear here. Admins can also view and respond to them."
            />
          ) : (
            <div className="mt-6 space-y-4">
              {tickets.map((ticket) => {
                const isMine =
                  ticket.raised_by_email.toLowerCase() === userEmail
                return (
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
                            <span className={`h-3.5 w-3.5 ${isMine ? 'text-blue-400' : 'text-white/50'}`}>
                              {isMine ? <Ticket className="h-3.5 w-3.5" /> : <UserRound className="h-3.5 w-3.5" />}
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
                      <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
                        {ticket.assigned_to && (
                          <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/80">
                            Assigned: {ticket.assigned_to}
                          </span>
                        )}
                        {ticket.admin_response && (
                          <div className="bg-[#1a1a1a]/50 rounded-xl border border-white/5 p-3 max-w-xs text-sm text-white/80">
                            <p className="font-semibold text-white mb-1">Admin Response:</p>
                            <p>{ticket.admin_response}</p>
                            {ticket.resolved_at && (
                              <p className="mt-1 text-xs text-white/50">
                                Resolved on {formatDate(ticket.resolved_at)}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  )
}
