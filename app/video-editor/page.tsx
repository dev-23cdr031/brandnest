'use client'

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Banknote, Briefcase, CalendarDays, CheckCircle2, ClipboardList, LayoutDashboard, Loader2, MessageCircle, Play, Plus, Trash2, UserRound, UsersRound, Video, Wallet } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { isVideoEditorEmail } from '@/lib/roles'
import { DashboardShell, DashboardHeader, WelcomeBanner, StatCard, Tabs, StatusBadge, EmptyState, LoadingState } from '@/components/dashboard'

type VideoEditorProject = { id: string; editor_email: string; project_title: string; client_name: string; project_type: string; status: 'Assigned' | 'In Progress' | 'Review' | 'Completed' | 'On Hold'; deadline: string | null; video_duration: string | null; format: string | null; amount: string | null; notes: string; created_at: string }
type VideoEditorClient = { id: string; client_name: string; client_email: string | null; company: string | null; project_type: string | null; assigned_to_email: string; status: 'Assigned' | 'In Progress' | 'Completed' | 'On Hold'; notes: string; created_at: string }
type VideoEditorEarning = { id: string; editor_email: string; project_title: string; amount_earned: string; source: string | null; paid: boolean; paid_at: string | null; description: string | null; created_at: string }

const inputClass = 'mt-2 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-red-400'

function formatDate(iso: string | null) { if (!iso) return '—'; return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) }
function parseAmount(amount: string | null) { if (!amount) return 0; const num = parseFloat(String(amount).replace(/[^0-9.-]/g, '')); return isNaN(num) ? 0 : num }

export default function VideoEditorPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [userName, setUserName] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [activeTab, setActiveTab] = useState<'overview' | 'projects' | 'clients' | 'earnings' | 'messages'>('overview')
  const [projects, setProjects] = useState<VideoEditorProject[]>([])
  const [clients, setClients] = useState<VideoEditorClient[]>([])
  const [earnings, setEarnings] = useState<VideoEditorEarning[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [projectForm, setProjectForm] = useState({ project_title: '', client_name: '', project_type: 'YouTube', status: 'Assigned', deadline: '', video_duration: '', format: '', amount: '', notes: '' })
  const [clientForm, setClientForm] = useState({ client_name: '', client_email: '', company: '', project_type: '', status: 'Assigned', notes: '' })
  const [earningForm, setEarningForm] = useState({ project_title: '', amount_earned: '', source: '', paid: false, paid_at: '', description: '' })

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || !isVideoEditorEmail(user.email)) { router.replace('/login'); return }
      setUserEmail(user.email?.toLowerCase().trim() || '')
      setUserName((user.user_metadata?.full_name as string) || user.email?.split('@')[0] || 'Video Editor')
      setAuthorized(true); setChecking(false)
    }
    checkAuth()
  }, [router])

  const loadData = async () => {
    setLoading(true)
    const ue = userEmail.toLowerCase().trim()
    const [pR, cR, eR] = await Promise.all([
      supabase.from('video_editor_projects').select('*').eq('editor_email', ue).order('created_at', { ascending: false }),
      supabase.from('video_editor_clients').select('*').eq('assigned_to_email', ue).order('created_at', { ascending: false }),
      supabase.from('video_editor_earnings').select('*').eq('editor_email', ue).order('created_at', { ascending: false }),
    ])
    if (!pR.error && pR.data) setProjects(pR.data as VideoEditorProject[])
    if (!cR.error && cR.data) setClients(cR.data as VideoEditorClient[])
    if (!eR.error && eR.data) setEarnings(eR.data as VideoEditorEarning[])
    setLoading(false)
  }

  useEffect(() => {
    if (!authorized) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      const ue = userEmail.toLowerCase().trim()
      const [pR, cR, eR] = await Promise.all([
        supabase.from('video_editor_projects').select('*').eq('editor_email', ue).order('created_at', { ascending: false }),
        supabase.from('video_editor_clients').select('*').eq('assigned_to_email', ue).order('created_at', { ascending: false }),
        supabase.from('video_editor_earnings').select('*').eq('editor_email', ue).order('created_at', { ascending: false }),
      ])
      if (!cancelled) {
        if (!pR.error && pR.data) setProjects(pR.data as VideoEditorProject[])
        if (!cR.error && cR.data) setClients(cR.data as VideoEditorClient[])
        if (!eR.error && eR.data) setEarnings(eR.data as VideoEditorEarning[])
        setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [authorized])

  async function handleAddProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    setMessage('')
    const { data, error: insertError } = await supabase.from('video_editor_projects').insert({
      ...projectForm,
      editor_email: userEmail,
      deadline: projectForm.deadline || null,
    }).select('*').single()
    if (insertError) {
      setError(`Could not add project: ${insertError.message}`)
    } else {
      setProjects((current) => [data as VideoEditorProject, ...current])
      setProjectForm({ project_title: '', client_name: '', project_type: 'YouTube', status: 'Assigned', deadline: '', video_duration: '', format: '', amount: '', notes: '' })
      setMessage('Video project added.')
    }
    setSaving(false)
  }

  async function handleProjectStatusChange(project: VideoEditorProject, status: VideoEditorProject['status']) {
    setError('')
    setMessage('')
    const { error: updateError } = await supabase.from('video_editor_projects').update({ status }).eq('id', project.id).eq('editor_email', userEmail)
    if (updateError) {
      setError(`Could not update project status: ${updateError.message}`)
      return
    }
    setProjects((current) => current.map((item) => item.id === project.id ? { ...item, status } : item))
    setMessage('Project status updated.')
  }

  async function handleDeleteProject(project: VideoEditorProject) {
    if (!window.confirm(`Delete the project “${project.project_title}”?`)) return
    setError('')
    setMessage('')
    const { error: deleteError } = await supabase.from('video_editor_projects').delete().eq('id', project.id).eq('editor_email', userEmail)
    if (deleteError) {
      setError(`Could not delete project: ${deleteError.message}`)
      return
    }
    setProjects((current) => current.filter((item) => item.id !== project.id))
    setMessage('Project deleted.')
  }

  async function handleAddClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    setMessage('')
    const { data, error: insertError } = await supabase.from('video_editor_clients').insert({
      ...clientForm,
      assigned_to_email: userEmail,
      client_email: clientForm.client_email || null,
      company: clientForm.company || null,
      project_type: clientForm.project_type || null,
    }).select('*').single()
    if (insertError) {
      setError(`Could not add client: ${insertError.message}`)
    } else {
      setClients((current) => [data as VideoEditorClient, ...current])
      setClientForm({ client_name: '', client_email: '', company: '', project_type: '', status: 'Assigned', notes: '' })
      setMessage('Client added.')
    }
    setSaving(false)
  }

  async function handleClientStatusChange(client: VideoEditorClient, status: VideoEditorClient['status']) {
    setError('')
    setMessage('')
    const { error: updateError } = await supabase.from('video_editor_clients').update({ status }).eq('id', client.id).eq('assigned_to_email', userEmail)
    if (updateError) {
      setError(`Could not update client status: ${updateError.message}`)
      return
    }
    setClients((current) => current.map((item) => item.id === client.id ? { ...item, status } : item))
    setMessage('Client status updated.')
  }

  async function handleDeleteClient(client: VideoEditorClient) {
    if (!window.confirm(`Delete the client “${client.client_name}”?`)) return
    setError('')
    setMessage('')
    const { error: deleteError } = await supabase.from('video_editor_clients').delete().eq('id', client.id).eq('assigned_to_email', userEmail)
    if (deleteError) {
      setError(`Could not delete client: ${deleteError.message}`)
      return
    }
    setClients((current) => current.filter((item) => item.id !== client.id))
    setMessage('Client deleted.')
  }

  async function handleAddEarning(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    setMessage('')
    const { data, error: insertError } = await supabase.from('video_editor_earnings').insert({
      ...earningForm,
      editor_email: userEmail,
      paid_at: earningForm.paid ? earningForm.paid_at || new Date().toISOString() : null,
      source: earningForm.source || null,
      description: earningForm.description || null,
    }).select('*').single()
    if (insertError) {
      setError(`Could not add earning: ${insertError.message}`)
    } else {
      setEarnings((current) => [data as VideoEditorEarning, ...current])
      setEarningForm({ project_title: '', amount_earned: '', source: '', paid: false, paid_at: '', description: '' })
      setMessage('Earning added.')
    }
    setSaving(false)
  }

  async function handleEarningPaidChange(earning: VideoEditorEarning, paid: boolean) {
    setError('')
    setMessage('')
    const paidAt = paid ? earning.paid_at || new Date().toISOString() : null
    const { error: updateError } = await supabase.from('video_editor_earnings')
      .update({ paid, paid_at: paidAt }).eq('id', earning.id).eq('editor_email', userEmail)
    if (updateError) {
      setError(`Could not update payment status: ${updateError.message}`)
      return
    }
    setEarnings((current) => current.map((item) => item.id === earning.id ? { ...item, paid, paid_at: paidAt } : item))
    setMessage(paid ? 'Earning marked as paid.' : 'Earning marked as pending.')
  }

  async function handleDeleteEarning(earning: VideoEditorEarning) {
    if (!window.confirm(`Delete the earning for “${earning.project_title}”?`)) return
    setError('')
    setMessage('')
    const { error: deleteError } = await supabase.from('video_editor_earnings').delete().eq('id', earning.id).eq('editor_email', userEmail)
    if (deleteError) {
      setError(`Could not delete earning: ${deleteError.message}`)
      return
    }
    setEarnings((current) => current.filter((item) => item.id !== earning.id))
    setMessage('Earning deleted.')
  }

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-white">
        <div className="flex items-center gap-3 text-white/70">
          <Loader2 className="h-6 w-6 animate-spin text-red-400" />
          Verifying Video Editor access...
        </div>
      </main>
    )
  }

  if (!authorized) return null

  const totalEarned = earnings.reduce((sum, earning) => sum + parseAmount(earning.amount_earned), 0)
  const paidEarnings = earnings.filter((earning) => earning.paid).length
  const totalProjects = projects.length
  const inProgressProjects = projects.filter((project) => project.status === 'In Progress').length
  const completedProjects = projects.filter((project) => project.status === 'Completed').length
  const pendingEarnings = earnings
    .filter((earning) => !earning.paid)
    .reduce((sum, earning) => sum + parseAmount(earning.amount_earned), 0)

  const statCards = [
    { label: 'Projects', value: totalProjects, icon: Video, accent: 'text-blue-400 bg-blue-500/10' },
    { label: 'In Progress', value: inProgressProjects, icon: Briefcase, accent: 'text-amber-400 bg-amber-500/10' },
    { label: 'Completed', value: completedProjects, icon: CheckCircle2, accent: 'text-emerald-400 bg-emerald-500/10' },
    { label: 'Clients', value: clients.length, icon: UsersRound, accent: 'text-purple-400 bg-purple-500/10' },
    { label: 'Total Earnings', value: `₹${totalEarned.toLocaleString('en-IN')}`, icon: Banknote, accent: 'text-red-400 bg-red-500/10' },
    { label: 'Pending Earnings', value: `₹${pendingEarnings.toLocaleString('en-IN')}`, icon: Wallet, accent: 'text-orange-400 bg-orange-500/10' },
  ]

  const tabs = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: Video },
    { id: 'clients', label: 'Clients', icon: UsersRound },
    { id: 'earnings', label: 'Earnings', icon: Wallet },
    { id: 'messages', label: 'Messages', icon: MessageCircle },
  ] as const

  return (
    <DashboardShell>
      <DashboardHeader
        brandLabel="Brandnest Video"
        title="Video Editor Dashboard"
        userName={userName}
        roleLabel="Video Editor"
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <WelcomeBanner
          eyebrow="Video Editing Workspace"
          title={`Welcome back, ${userName}!`}
          description="Manage your video editing projects, track clients, and monitor earnings from one place."
          statValue={`₹${totalEarned.toLocaleString('en-IN')}`}
          statLabel="Total Earned"
        />

        <div className="mt-6 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {statCards.map(({ label, value, icon, accent }) => (
            <StatCard key={label} label={label} value={value} icon={icon} accent={accent} />
          ))}
        </div>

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

        <Tabs tabs={tabs} activeTab={activeTab} onChange={(id) => setActiveTab(id as typeof activeTab)} />
        {activeTab === 'overview' && (
          <section className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <article className="rounded-3xl border border-white/10 bg-white/[0.04] p-6">
              <div className="flex items-center gap-3">
                <ClipboardList className="h-5 w-5 text-red-400" />
                <h2 className="text-xl font-black text-white">Recent Projects</h2>
              </div>
              {loading ? (
                <LoadingState label="Loading projects..." />
              ) : projects.length === 0 ? (
                <EmptyState icon={ClipboardList} title="No projects yet" description="Add your first video editing project from the Video Projects tab." />
              ) : (
                <div className="mt-6 space-y-4">
                  {projects.slice(0, 5).map((project) => (
                    <article key={project.id} className="rounded-xl border border-white/10 bg-black/25 p-4 transition hover:border-white/20">
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="font-bold text-white">{project.project_title}</h3>
                        <StatusBadge status={project.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/80">
                        <span className="inline-flex items-center gap-1">
                          <UserRound className="h-3.5 w-3.5 text-white/50" />
                          {project.client_name}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Video className="h-3.5 w-3.5 text-white/50" />
                          {project.project_type}
                        </span>
                        {project.deadline && (
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5 text-white/50" />
                            {formatDate(project.deadline)}
                          </span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </article>

            <article className="rounded-3xl border border-white/10 bg-white/[0.04] p-6">
              <div className="flex items-center gap-3">
                <UsersRound className="h-5 w-5 text-purple-400" />
                <h2 className="text-xl font-black text-white">Recent Clients</h2>
              </div>
              {loading ? (
                <LoadingState label="Loading clients..." />
              ) : clients.length === 0 ? (
                <EmptyState icon={UsersRound} title="No clients yet" description="Add your first client from the Clients tab." />
              ) : (
                <div className="mt-6 space-y-4">
                  {clients.slice(0, 5).map((client) => (
                    <article key={client.id} className="rounded-xl border border-white/10 bg-black/25 p-4 transition hover:border-white/20">
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="font-bold text-white">{client.client_name}</h3>
                        <StatusBadge status={client.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/80">
                        {client.client_email && (
                          <span className="inline-flex items-center gap-1">
                            <UserRound className="h-3.5 w-3.5 text-white/50" />
                            {client.client_email}
                          </span>
                        )}
                        {client.company && (
                          <span className="inline-flex items-center gap-1">
                            <Briefcase className="h-3.5 w-3.5 text-white/50" />
                            {client.company}
                          </span>
                        )}
                        {client.project_type && (
                          <span className="inline-flex items-center gap-1">
                            <Video className="h-3.5 w-3.5 text-white/50" />
                            {client.project_type}
                          </span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </article>

            <article className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 col-span-2 lg:col-span-3">
              <div className="flex items-center gap-3">
                <Banknote className="h-5 w-5 text-red-400" />
                <h2 className="text-xl font-black text-white">Earnings Overview</h2>
              </div>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-black/30 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">Total Earned</p>
                  <p className="text-2xl font-black text-white">₹{totalEarned.toLocaleString('en-IN')}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/30 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">Paid Out</p>
                  <p className="text-2xl font-black text-white">{paidEarnings} payments</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/30 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">Pending</p>
                  <p className="text-2xl font-black text-white">
                    ₹{(earnings.filter((e) => !e.paid).reduce((sum, e) => sum + parseAmount(e.amount_earned), 0)).toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/30 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">Avg per Project</p>
                  <p className="text-2xl font-black text-white">
                    ₹{(totalProjects > 0 ? Math.floor(totalEarned / totalProjects) : 0).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
            </article>
          </section>
        )}
        {activeTab === 'projects' && (
          <section className="mt-6">
            <form onSubmit={handleAddProject} className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 mb-10">
              <div className="flex items-center gap-3 mb-4">
                <Plus className="h-5 w-5 text-red-400" />
                <h2 className="text-xl font-black text-white">Add New Video Project</h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Project Title *</span>
                  <input required type="text" value={projectForm.project_title} onChange={(e) => setProjectForm({ ...projectForm, project_title: e.target.value })} placeholder="e.g. Brand Promo Reel" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Client Name *</span>
                  <input required type="text" value={projectForm.client_name} onChange={(e) => setProjectForm({ ...projectForm, client_name: e.target.value })} placeholder="e.g. Acme Corp" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Project Type</span>
                  <select value={projectForm.project_type} onChange={(e) => setProjectForm({ ...projectForm, project_type: e.target.value })} className={inputClass}>
                    <option value="YouTube">YouTube Video</option>
                    <option value="Reels">Instagram Reels</option>
                    <option value="Shorts">YouTube Shorts</option>
                    <option value="Corporate">Corporate Video</option>
                    <option value="Wedding">Wedding Video</option>
                    <option value="Ad">Commercial Ad</option>
                    <option value="Documentary">Documentary</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Status</span>
                  <select value={projectForm.status} onChange={(e) => setProjectForm({ ...projectForm, status: e.target.value })} className={inputClass}>
                    <option value="Assigned">Assigned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Review">In Review</option>
                    <option value="Completed">Completed</option>
                    <option value="On Hold">On Hold</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Deadline</span>
                  <input type="datetime-local" value={projectForm.deadline} onChange={(e) => setProjectForm({ ...projectForm, deadline: e.target.value })} className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Duration</span>
                  <input type="text" value={projectForm.video_duration} onChange={(e) => setProjectForm({ ...projectForm, video_duration: e.target.value })} placeholder="e.g. 5:30" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Format</span>
                  <input type="text" value={projectForm.format} onChange={(e) => setProjectForm({ ...projectForm, format: e.target.value })} placeholder="e.g. 1080p MP4" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Amount (₹)</span>
                  <input type="text" value={projectForm.amount} onChange={(e) => setProjectForm({ ...projectForm, amount: e.target.value })} placeholder="e.g. 5000" className={inputClass} />
                </label>
                <label className="block sm:col-span-2 lg:col-span-3">
                  <span className="text-sm font-semibold text-white/75">Notes</span>
                  <textarea rows={3} value={projectForm.notes} onChange={(e) => setProjectForm({ ...projectForm, notes: e.target.value })} placeholder="Editing notes, client requirements..." className={inputClass} />
                </label>
              </div>
              <button type="submit" disabled={saving} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-red-500 px-6 py-3 font-bold text-white shadow-[0_20px_60px_rgba(220,38,38,0.3)] transition hover:from-red-500 hover:to-red-400 disabled:opacity-60">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {saving ? 'Adding...' : 'Add Project'}
              </button>
            </form>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Video className="h-5 w-5 text-red-400" />
                <h2 className="text-xl font-black text-white">All Video Projects</h2>
              </div>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/80">{projects.length} total</span>
            </div>

            {loading ? (
              <LoadingState label="Loading projects..." />
            ) : projects.length === 0 ? (
              <EmptyState icon={Video} title="No video projects yet" description="Add your first video editing project using the form above." />
            ) : (
              <div className="mt-6 space-y-4">
                {projects.map((project) => (
                  <article key={project.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-white/20">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className="text-lg font-bold text-white">{project.project_title}</h3>
                          <StatusBadge status={project.status} />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/80">
                          {project.client_name && <span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5 text-red-400" />{project.client_name}</span>}
                          {project.project_type && <span className="inline-flex items-center gap-1.5"><Video className="h-3.5 w-3.5 text-red-400" />{project.project_type}</span>}
                          {project.video_duration && <span className="inline-flex items-center gap-1.5"><Play className="h-3.5 w-3.5 text-red-400" />{project.video_duration}</span>}
                          {project.format && <span className="inline-flex items-center gap-1.5"><UsersRound className="h-3.5 w-3.5 text-red-400" />{project.format}</span>}
                        </div>
                        {project.deadline && (
                          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/80">
                            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-red-400" />{formatDate(project.deadline)}</span>
                          </div>
                        )}
                        {project.amount && (
                          <div className="mt-2 flex items-center gap-2 text-sm font-bold text-red-300"><Banknote className="h-4 w-4" />₹{parseAmount(project.amount).toLocaleString('en-IN')}</div>
                        )}
                        {project.notes && (
                          <p className="mt-3 rounded-xl border border-white/5 bg-black/25 px-4 py-3 text-sm leading-6 text-white/85">{project.notes}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <select value={project.status} onChange={(e) => handleProjectStatusChange(project, e.target.value as VideoEditorProject['status'])} className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm font-semibold text-white outline-none transition focus:border-red-400">
                          <option value="Assigned">Assigned</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Review">Review</option>
                          <option value="Completed">Completed</option>
                          <option value="On Hold">On Hold</option>
                        </select>
                        <button type="button" onClick={() => handleDeleteProject(project)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-400/20 bg-red-500/10 text-red-300 transition hover:bg-red-500/20" aria-label={`Delete project ${project.project_title}`}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {activeTab === 'clients' && (
          <section className="mt-6">
            <form onSubmit={handleAddClient} className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 mb-10">
              <div className="flex items-center gap-3 mb-4">
                <Plus className="h-5 w-5 text-red-400" />
                <h2 className="text-xl font-black text-white">Add New Client</h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Client Name *</span>
                  <input required type="text" value={clientForm.client_name} onChange={(e) => setClientForm({ ...clientForm, client_name: e.target.value })} placeholder="e.g. Acme Corp" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Client Email</span>
                  <input type="email" value={clientForm.client_email} onChange={(e) => setClientForm({ ...clientForm, client_email: e.target.value })} placeholder="client@email.com" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Company</span>
                  <input type="text" value={clientForm.company} onChange={(e) => setClientForm({ ...clientForm, company: e.target.value })} placeholder="e.g. Acme Inc" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Project Type</span>
                  <input type="text" value={clientForm.project_type} onChange={(e) => setClientForm({ ...clientForm, project_type: e.target.value })} placeholder="e.g. YouTube, Reels" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Status</span>
                  <select value={clientForm.status} onChange={(e) => setClientForm({ ...clientForm, status: e.target.value })} className={inputClass}>
                    <option value="Assigned">Assigned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="On Hold">On Hold</option>
                  </select>
                </label>
                <label className="block sm:col-span-2 lg:col-span-3">
                  <span className="text-sm font-semibold text-white/75">Notes</span>
                  <textarea rows={3} value={clientForm.notes} onChange={(e) => setClientForm({ ...clientForm, notes: e.target.value })} placeholder="Client contact details, requirements..." className={inputClass} />
                </label>
              </div>
              <button type="submit" disabled={saving} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-red-500 px-6 py-3 font-bold text-white shadow-[0_20px_60px_rgba(220,38,38,0.3)] transition hover:from-red-500 hover:to-red-400 disabled:opacity-60">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {saving ? 'Adding...' : 'Add Client'}
              </button>
            </form>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <UsersRound className="h-5 w-5 text-purple-400" />
                <h2 className="text-xl font-black text-white">All Clients</h2>
              </div>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/80">{clients.length} total</span>
            </div>

            {loading ? (
              <LoadingState label="Loading clients..." />
            ) : clients.length === 0 ? (
              <EmptyState icon={UsersRound} title="No clients yet" description="Add your first client using the form above." />
            ) : (
              <div className="mt-6 space-y-4">
                {clients.map((client) => (
                  <article key={client.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-white/20">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className="text-lg font-bold text-white">{client.client_name}</h3>
                          <StatusBadge status={client.status} />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/80">
                          {client.client_email && <span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5 text-purple-400" />{client.client_email}</span>}
                          {client.company && <span className="inline-flex items-center gap-1.5"><Briefcase className="h-3.5 w-3.5 text-purple-400" />{client.company}</span>}
                          {client.project_type && <span className="inline-flex items-center gap-1.5"><Video className="h-3.5 w-3.5 text-purple-400" />{client.project_type}</span>}
                        </div>
                        {client.notes && (
                          <p className="mt-3 rounded-xl border border-white/5 bg-black/25 px-4 py-3 text-sm leading-6 text-white/85">{client.notes}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <select value={client.status} onChange={(e) => handleClientStatusChange(client, e.target.value as VideoEditorClient['status'])} className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm font-semibold text-white outline-none transition focus:border-red-400">
                          <option value="Assigned">Assigned</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="On Hold">On Hold</option>
                        </select>
                        <button type="button" onClick={() => handleDeleteClient(client)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-400/20 bg-red-500/10 text-red-300 transition hover:bg-red-500/20" aria-label={`Delete client ${client.client_name}`}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {activeTab === 'earnings' && (
          <section className="mt-6">
            <form onSubmit={handleAddEarning} className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 mb-10">
              <div className="flex items-center gap-3 mb-4">
                <Plus className="h-5 w-5 text-red-400" />
                <h2 className="text-xl font-black text-white">Add Earning</h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Project Title *</span>
                  <input required type="text" value={earningForm.project_title} onChange={(e) => setEarningForm({ ...earningForm, project_title: e.target.value })} placeholder="e.g. Brand Promo Reel" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Amount (₹) *</span>
                  <input required type="text" value={earningForm.amount_earned} onChange={(e) => setEarningForm({ ...earningForm, amount_earned: e.target.value })} placeholder="e.g. 5000" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Source</span>
                  <input type="text" value={earningForm.source} onChange={(e) => setEarningForm({ ...earningForm, source: e.target.value })} placeholder="e.g. Client Payment" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Paid</span>
                  <input type="checkbox" checked={earningForm.paid} onChange={(e) => setEarningForm({ ...earningForm, paid: e.target.checked })} className="mt-1 rounded-xl border-white/30 bg-black/40 text-red-500 focus:ring-red-500" />
                </label>
                {earningForm.paid && (
                  <label className="block">
                    <span className="text-sm font-semibold text-white/75">Paid Date</span>
                    <input type="datetime-local" value={earningForm.paid_at} onChange={(e) => setEarningForm({ ...earningForm, paid_at: e.target.value })} className={inputClass} />
                  </label>
                )}
                <label className="block sm:col-span-2 lg:col-span-3">
                  <span className="text-sm font-semibold text-white/75">Description</span>
                  <textarea rows={3} value={earningForm.description} onChange={(e) => setEarningForm({ ...earningForm, description: e.target.value })} placeholder="Payment details..." className={inputClass} />
                </label>
              </div>
              <button type="submit" disabled={saving} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-red-500 px-6 py-3 font-bold text-white shadow-[0_20px_60px_rgba(220,38,38,0.3)] transition hover:from-red-500 hover:to-red-400 disabled:opacity-60">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {saving ? 'Adding...' : 'Add Earning'}
              </button>
            </form>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Banknote className="h-5 w-5 text-red-400" />
                <h2 className="text-xl font-black text-white">All Earnings</h2>
              </div>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/80">{earnings.length} total</span>
            </div>

            {loading ? (
              <LoadingState label="Loading earnings..." />
            ) : earnings.length === 0 ? (
              <EmptyState icon={Banknote} title="No earnings yet" description="Add your first earning using the form above." />
            ) : (
              <div className="mt-6 space-y-4">
                {earnings.map((earning) => (
                  <article key={earning.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-white/20">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className="text-lg font-bold text-white">{earning.project_title}</h3>
                          {earning.paid ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">Paid</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">Pending</span>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/80">
                          {earning.source && <span className="inline-flex items-center gap-1.5"><Briefcase className="h-3.5 w-3.5 text-red-400" />{earning.source}</span>}
                          {earning.paid_at && <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-red-400" />{formatDate(earning.paid_at)}</span>}
                        </div>
                        <div className="mt-2 flex items-center gap-2 text-sm font-bold text-red-300"><Banknote className="h-4 w-4" />₹{parseAmount(earning.amount_earned).toLocaleString('en-IN')}</div>
                        {earning.description && (
                          <p className="mt-3 rounded-xl border border-white/5 bg-black/25 px-4 py-3 text-sm leading-6 text-white/85">{earning.description}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button type="button" onClick={() => handleEarningPaidChange(earning, !earning.paid)} className={`flex h-9 w-9 items-center justify-center rounded-xl border px-2 py-2 text-sm font-semibold transition ${earning.paid ? 'border-emerald-400/20 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20' : 'border-amber-400/20 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'}`}>
                          {earning.paid ? <CheckCircle2 className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        </button>
                        <button type="button" onClick={() => handleDeleteEarning(earning)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-400/20 bg-red-500/10 text-red-300 transition hover:bg-red-500/20" aria-label={`Delete earning ${earning.project_title}`}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'messages' && (
          <section className="mt-6">
            <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6">
              <div className="flex items-center gap-3">
                <MessageCircle className="h-5 w-5 text-red-400" />
                <h2 className="text-xl font-black text-white">Messages</h2>
              </div>
              <p className="mt-4 text-sm text-white/60">
                Send and receive messages with clients and the Brandnest team.
              </p>
              <div className="mt-8 rounded-xl border border-white/10 bg-black/25 p-6 text-center text-white/50">
                <p>Message center coming soon - connect with clients about your video projects.</p>
              </div>
            </div>
          </section>
        )}

      </div>
    </DashboardShell>
  )
}
