'use client'

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Activity,
  Banknote,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  Loader2,
  LogIn,
  Mail,
  Phone,
  Plus,
  Ticket,
  Trash2,
  Triangle,
  UserRound,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { isAdminEmail } from '@/lib/roles'

type Project = {
  id: string
  company_name: string
  project_title: string
  description: string
  monthly_amount: string
  due_day: number
  status: 'Active' | 'Completed' | 'On Hold' | 'Cancelled'
  priority: 'Low' | 'Medium' | 'High' | 'Urgent'
  contact_email: string
  contact_phone: string
  created_at: string
}

type Payment = {
  id: string
  project_id: string
  month: string
  amount_due: string
  amount_paid: string
  status: 'Pending' | 'Paid' | 'Partial' | 'Overdue'
  paid_date: string | null
  notes: string
}

const statusStyles: Record<Project['status'], string> = {
  Active: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  Completed: 'bg-blue-500/15 text-blue-300 border-blue-400/30',
  'On Hold': 'bg-purple-500/15 text-purple-300 border-purple-400/30',
  Cancelled: 'bg-red-500/15 text-red-300 border-red-400/30',
}

const priorityStyles: Record<Project['priority'], string> = {
  Low: 'bg-green-500/15 text-green-300 border-green-400/30',
  Medium: 'bg-blue-500/15 text-blue-300 border-blue-400/30',
  High: 'bg-orange-500/15 text-orange-300 border-orange-400/30',
  Urgent: 'bg-red-500/15 text-red-300 border-red-400/30',
}

const paymentStatusStyles: Record<Payment['status'], string> = {
  Pending: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  Paid: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  Partial: 'bg-blue-500/15 text-blue-300 border-blue-400/30',
  Overdue: 'bg-red-500/15 text-red-300 border-red-400/30',
}

function formatDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function parseAmount(amount: string) {
  const num = parseFloat(String(amount).replace(/[^0-9.-]/g, ''))
  return isNaN(num) ? 0 : num
}

function isPaymentStatus(status: string): status is Payment['status'] {
  return status === 'Pending' || status === 'Paid' || status === 'Partial' || status === 'Overdue'
}

function getMonthLabel(month: string) {
  const [y, m] = month.split('-')
  return new Date(parseInt(y), parseInt(m) - 1, 1).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  })
}

export default function AdminOurProjectsPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [projects, setProjects] = useState<Project[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [selectedMonth, setSelectedMonth] = useState<string>('')
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [paymentForm, setPaymentForm] = useState<{
    amount_due: string
    amount_paid: string
    status: Payment['status']
    paid_date: string
    notes: string
  }>({
    amount_due: '',
    amount_paid: '',
    status: 'Pending',
    paid_date: '',
    notes: '',
  })

  const [projectForm, setProjectForm] = useState<{
    company_name: string
    project_title: string
    description: string
    monthly_amount: string
    due_day: string
    status: Project['status']
    priority: Project['priority']
    contact_email: string
    contact_phone: string
  }>({
    company_name: '',
    project_title: '',
    description: '',
    monthly_amount: '',
    due_day: '1',
    status: 'Active',
    priority: 'Medium',
    contact_email: '',
    contact_phone: '',
  })

  // ============ AUTH ============
  useEffect(() => {
    const checkAuth = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user || !isAdminEmail(user.email)) {
        router.replace('/login')
        return
      }

      setAuthorized(true)
      setChecking(false)
    }

    checkAuth()
  }, [router])

  // ============ DATA LOADING ============
  const loadData = async () => {
    setLoading(true)
    const [projRes, payRes] = await Promise.all([
      supabase
        .from('admin_projects')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase.from('admin_project_payments').select('*').order('month', { ascending: false }),
    ])

    if (!projRes.error && projRes.data) {
      setProjects(projRes.data as Project[])
    }
    if (!payRes.error && payRes.data) {
      setPayments(payRes.data as Payment[])
    }
    setLoading(false)
  }

  useEffect(() => {
    if (!authorized) return
    let cancelled = false

    ;(async () => {
      await loadData()
    })()

    return () => {
      cancelled = true
    }
  }, [authorized])

  // ============ HANDLERS ============
  const handleAddProject = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')

    const { error } = await supabase.from('admin_projects').insert({
      title: projectForm.project_title,
      company_name: projectForm.company_name,
      project_title: projectForm.project_title,
      description: projectForm.description,
      monthly_amount: projectForm.monthly_amount,
      due_day: parseInt(projectForm.due_day) || 1,
      status: projectForm.status,
      priority: projectForm.priority,
      contact_email: projectForm.contact_email,
      contact_phone: projectForm.contact_phone,
    })

    setSaving(false)
    if (error) {
      setError(`Failed to add project: ${error.message}`)
      return
    }

    setMessage(`Project "${projectForm.project_title}" added`)
    setProjectForm({
      company_name: '',
      project_title: '',
      description: '',
      monthly_amount: '',
      due_day: '1',
      status: 'Active',
      priority: 'Medium',
      contact_email: '',
      contact_phone: '',
    })
    loadData()
  }

  const handleStatusChange = async (project: Project, nextStatus: Project['status']) => {
    const { error } = await supabase
      .from('admin_projects')
      .update({ status: nextStatus })
      .eq('id', project.id)

    if (!error) {
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, status: nextStatus } : p))
      )
      setMessage(`Status updated to "${nextStatus}"`)
    } else {
      setError(`Failed to update status: ${error.message}`)
    }
  }

  const handleDeleteProject = async (project: Project) => {
    if (
      !window.confirm(`Delete project "${project.project_title}"? This cannot be undone.`)
    )
      return

    const { error } = await supabase.from('admin_projects').delete().eq('id', project.id)
    if (!error) {
      setProjects((prev) => prev.filter((p) => p.id !== project.id))
      setMessage(`Project "${project.project_title}" deleted`)
    } else {
      setError(`Failed to delete project: ${error.message}`)
    }
  }

  const handleOpenPaymentModal = (project: Project) => {
    setSelectedProject(project)
    const currentMonth = new Date().toISOString().slice(0, 7)
    setSelectedMonth(currentMonth)
    const existing = payments.find(
      (p) => p.project_id === project.id && p.month === currentMonth
    )
    if (existing) {
      setPaymentForm({
        amount_due: existing.amount_due,
        amount_paid: existing.amount_paid,
        status: existing.status,
        paid_date: existing.paid_date ? existing.paid_date.slice(0, 10) : '',
        notes: existing.notes,
      })
    } else {
      setPaymentForm({
        amount_due: project.monthly_amount,
        amount_paid: '',
        status: 'Pending',
        paid_date: '',
        notes: '',
      })
    }
  }

  const handleSavePayment = async () => {
    if (!selectedProject) return
    setSaving(true)
    const { error } = await supabase.from('admin_project_payments').upsert({
      project_id: selectedProject.id,
      month: selectedMonth,
      amount_due: paymentForm.amount_due,
      amount_paid: paymentForm.amount_paid,
      status: paymentForm.status,
      paid_date: paymentForm.paid_date || null,
      notes: paymentForm.notes,
    })
    setSaving(false)
    if (error) {
      setError(`Failed to save payment: ${error.message}`)
      return
    }
    setMessage(`Payment saved for ${selectedProject.project_title}`)
    setSelectedProject(null)
    loadData()
  }

  // ============ STATS ============
  const totalProjects = projects.length
  const completedCount = projects.filter((p) => p.status === 'Completed').length
  const totalValue = projects.reduce((sum, p) => sum + parseAmount(p.monthly_amount), 0)
  const activeCount = projects.filter((p) => p.status === 'Active').length
  const pendingPayments = payments.filter((p) => p.status === 'Pending').length
  const overduePayments = payments.filter((p) => p.status === 'Overdue').length

  const statCards = [
    {
      label: 'Total Projects',
      value: totalProjects,
      icon: Briefcase,
      accent: 'text-blue-400 bg-blue-500/10',
    },
    {
      label: 'Active',
      value: activeCount,
      icon: CheckCircle2,
      accent: 'text-emerald-400 bg-emerald-500/10',
    },
    {
      label: 'Pending Payments',
      value: pendingPayments,
      icon: Clock,
      accent: 'text-amber-400 bg-amber-500/10',
    },
    {
      label: 'Overdue',
      value: overduePayments,
      icon: Triangle,
      accent: 'text-red-400 bg-red-500/10',
    },
    {
      label: 'Total Value',
      value: `₹${totalValue.toLocaleString('en-IN')}`,
      icon: Banknote,
      accent: 'text-red-400 bg-red-500/10',
    },
  ]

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
              <h1 className="text-xl font-black leading-tight text-white">Our Projects</h1>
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
            <Link
              href="/admin/tickets"
              className="inline-flex items-center gap-2 rounded-full border border-purple-400/30 bg-purple-500/10 px-4 py-2 text-sm font-semibold text-purple-300 transition hover:bg-purple-500/20"
            >
              <Ticket className="h-4 w-4" />
              Tickets
            </Link>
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
        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {statCards.map(({ label, value, icon: Icon, accent }) => (
            <article key={label} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${accent}`}>
                <Icon className="h-5 w-5" />
              </div>
              <p className="mt-4 text-3xl font-black text-white">{value}</p>
              <p className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-white/70">
                {label}
              </p>
            </article>
          ))}
        </div>

        {/* Message / Error */}
        {message && (
          <p className="mt-6 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {message}
          </p>
        )}
        {error && (
          <p className="mt-6 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </p>
        )}

        {/* Add Project form */}
        <section className="mt-8 rounded-3xl border border-white/10 bg-white/[0.04] p-6">
          <div className="flex items-center gap-3">
            <Plus className="h-5 w-5 text-red-400" />
            <h2 className="text-xl font-black text-white">Add a New Project</h2>
          </div>

          <form onSubmit={handleAddProject} className="mt-6 grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
            <label className="block">
              <span className="text-sm font-semibold text-white/75">Project Title *</span>
              <input
                required
                type="text"
                value={projectForm.project_title}
                onChange={(e) => setProjectForm((prev) => ({ ...prev, project_title: e.target.value }))}
                placeholder="e.g. Project Alpha"
                className="mt-2 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-red-400"
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-white/75">Client / Company</span>
              <input
                type="text"
                value={projectForm.company_name}
                onChange={(e) => setProjectForm((prev) => ({ ...prev, company_name: e.target.value }))}
                placeholder="e.g. Rohini Metals"
                className="mt-2 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-red-400"
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-white/75">Amount (₹)</span>
              <input
                type="text"
                value={projectForm.monthly_amount}
                onChange={(e) => setProjectForm((prev) => ({ ...prev, monthly_amount: e.target.value }))}
                placeholder="e.g. 50000"
                className="mt-2 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-red-400"
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-white/75">Status</span>
              <select
                value={projectForm.status}
                onChange={(e) =>
                  setProjectForm((prev) => ({ ...prev, status: e.target.value as Project['status'] }))
                }
                className="mt-2 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition focus:border-red-400"
              >
                <option value="Active">Active</option>
                <option value="Completed">Completed</option>
                <option value="On Hold">On Hold</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-white/75">Priority</span>
              <select
                value={projectForm.priority}
                onChange={(e) =>
                  setProjectForm((prev) => ({
                    ...prev,
                    priority: e.target.value as Project['priority'],
                  }))
                }
                className="mt-2 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition focus:border-red-400"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-white/75">Due Day (1-28)</span>
              <input
                type="number" min="1" max="28" placeholder="1"
                value={projectForm.due_day}
                onChange={(e) => setProjectForm((prev) => ({ ...prev, due_day: e.target.value }))}
                className="mt-2 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition focus:border-red-400"
              />
            </label>
            <label className="block sm:col-span-3 lg:col-span-4">
              <span className="text-sm font-semibold text-white/75">Description</span>
              <textarea
                rows={3}
                value={projectForm.description}
                onChange={(e) =>
                  setProjectForm((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Project requirements, scope, notes..."
                className="mt-2 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-red-400"
              />
            </label>

            <button
              type="submit"
              disabled={saving}
              className="col-span-1 sm:col-span-2 lg:col-span-3 mt-1 sm:mt-0 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-red-500 px-6 py-3 font-bold text-white shadow-[0_20px_60px_rgba(220,38,38,0.3)] transition hover:from-red-500 hover:to-red-400 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {saving ? 'Adding...' : 'Add Project'}
            </button>
          </form>
        </section>

        {/* All projects list */}
        <div className="mt-10">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Triangle className="h-5 w-5 text-red-400" />
              <h2 className="text-xl font-black text-white">All Projects</h2>
            </div>
            <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/80">
              {projects.length} total
            </span>
          </div>

          {loading ? (
            <div className="mt-6 flex items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] py-20 text-white/60">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-red-400" />
              Loading projects...
            </div>
          ) : projects.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] py-20 text-center">
              <Triangle className="mx-auto h-10 w-10 text-white/30" />
              <p className="mt-4 text-lg font-semibold text-white/70">
                No projects added yet
              </p>
              <p className="mt-2 text-sm text-white/50">
                Use the form above to add your first project.
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              {projects.map((project) => (
                <article
                  key={project.id}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-white/20"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <h3 className="text-lg font-bold text-white">{project.project_title}</h3>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusStyles[project.status]}`}
                        >
                          {project.status}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${priorityStyles[project.priority]}`}
                        >
                          {project.priority}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/80">
                        {project.company_name && (
                          <span className="inline-flex items-center gap-1.5">
                            <UserRound className="h-3.5 w-3.5 text-red-400" />
                            {project.company_name}
                          </span>
                        )}
                        <span className="font-semibold text-white">
                          ₹{parseAmount(project.monthly_amount).toLocaleString('en-IN')}
                        </span>
                        <span className="text-white/50">Due Day: {project.due_day}</span>
                        {project.contact_email && (
                          <span className="inline-flex items-center gap-1.5">
                            <Mail className="h-3.5 w-3.5 text-red-400" />
                            {project.contact_email}
                          </span>
                        )}
                        {project.contact_phone && (
                          <span className="inline-flex items-center gap-1.5">
                            <Phone className="h-3.5 w-3.5 text-red-400" />
                            {project.contact_phone}
                          </span>
                        )}
                      </div>
                      {project.description && (
                        <p className="mt-3 rounded-xl border border-white/5 bg-black/25 px-4 py-3 text-sm leading-6 text-white/85">
                          {project.description}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStatusChange(project, 'Active')}
                        className="h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-xs font-semibold text-white/70 transition hover:bg-white/10"
                      >
                        Planning
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusChange(project, 'Completed')}
                        className="h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-xs font-semibold text-white/70 transition hover:bg-white/10"
                      >
                        In Progress
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusChange(project, 'On Hold')}
                        className="h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-xs font-semibold text-white/70 transition hover:bg-white/10"
                      >
                        On Hold
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusChange(project, 'Cancelled')}
                        className="h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-xs font-semibold text-white/70 transition hover:bg-white/10"
                      >
                        Cancelled
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenPaymentModal(project)}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-400/20 bg-blue-500/10 text-blue-300 transition hover:bg-blue-500/20"
                        aria-label={`Collect payment for ${project.project_title}`}
                      >
                        <Calendar className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject(project)}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-400/20 bg-red-500/10 text-red-300 transition hover:bg-red-500/20"
                        aria-label={`Delete ${project.project_title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

        {/* Payment Modal */}
        {selectedProject && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
            <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-6 w-full max-w-md mx-4">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-black text-white">
                  Collect Payment - {selectedProject.project_title}
                </h2>
                <button
                  type="button"
                  onClick={() => setSelectedProject(null)}
                  className="rounded-lg border border-white/10 bg-white/[0.05] text-white/70 transition hover:bg-white/10"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
                    Company
                  </p>
                  <p className="text-white">{selectedProject.company_name}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
                    Month
                  </p>
                  <p className="text-white">{getMonthLabel(selectedMonth)}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
                    Amount Due (₹)
                  </p>
                  <input
                    type="text"
                    value={paymentForm.amount_due}
                    onChange={(e) =>
                      setPaymentForm({ ...paymentForm, amount_due: e.target.value })
                    }
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition focus:border-red-400"
                  />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
                    Amount Paid (₹)
                  </p>
                  <input
                    type="text"
                    value={paymentForm.amount_paid}
                    onChange={(e) =>
                      setPaymentForm({ ...paymentForm, amount_paid: e.target.value })
                    }
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition focus:border-red-400"
                  />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
                    Status
                  </p>
                  <select
                    value={paymentForm.status}
                    onChange={(e) => {
                      const status = e.target.value
                      if (isPaymentStatus(status)) {
                        setPaymentForm({ ...paymentForm, status })
                      }
                    }}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition focus:border-red-400"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Paid">Paid</option>
                    <option value="Partial">Partial</option>
                    <option value="Overdue">Overdue</option>
                  </select>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
                    Paid Date
                  </p>
                  <input
                    type="date"
                    value={paymentForm.paid_date}
                    onChange={(e) =>
                      setPaymentForm({ ...paymentForm, paid_date: e.target.value })
                    }
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition focus:border-red-400"
                  />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
                    Notes
                  </p>
                  <textarea
                    rows={2}
                    value={paymentForm.notes}
                    onChange={(e) =>
                      setPaymentForm({ ...paymentForm, notes: e.target.value })
                    }
                    placeholder="Payment notes..."
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition focus:border-red-400"
                  />
                </div>
              </div>

              <div className="mt-6 flex gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedProject(null)}
                  disabled={saving}
                  className="flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 text-sm font-semibold text-white/80 transition hover:bg-white/10 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSavePayment}
                  disabled={saving}
                  className="flex-1 rounded-xl bg-gradient-to-r from-red-600 to-red-500 px-4 py-3 text-sm font-bold text-white shadow-[0_20px_60px_rgba(220,38,38,0.3)] transition hover:from-red-500 hover:to-red-400 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Save Payment
                </button>
              </div>
            </div>
          </div>
        )}
    </main>
  )
}

