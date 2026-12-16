'use client'

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  Banknote,
  Briefcase,
  Camera,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  LayoutDashboard,
  Loader2,
  MessageCircle,
  Play,
  Plus,
  Trash2,
  UserRound,
  UsersRound,
  Wallet,
  Star,
  Target,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { isInfluencerEmail } from '@/lib/roles'
import {
  DashboardShell,
  DashboardHeader,
  WelcomeBanner,
  StatCard,
  Tabs,
  StatusBadge,
  EmptyState,
  LoadingState,
} from '@/components/dashboard'

type InfluencerCampaign = {
  id: string
  influencer_email: string
  brand_name: string
  campaign_name: string
  platform: string
  content_type: string
  status: 'Assigned' | 'In Progress' | 'Review' | 'Completed' | 'On Hold'
  deadline: string | null
  deliverables: string | null
  rate: string | null
  notes: string
  created_at: string
}

type InfluencerCollaboration = {
  id: string
  influencer_email: string
  collaborator_name: string
  collaborator_handle: string | null
  collaboration_type: 'Paid' | 'Barter' | 'Gifted'
  status: 'Proposed' | 'Accepted' | 'In Progress' | 'Completed' | 'Cancelled'
  notes: string
  created_at: string
}

type InfluencerEarning = {
  id: string
  influencer_email: string
  campaign_name: string
  brand_name: string
  amount_earned: string
  source: string | null
  paid: boolean
  paid_at: string | null
  description: string | null
  created_at: string
}

const inputClass =
  'mt-2 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-red-400'

function formatDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function parseAmount(amount: string | null) {
  if (!amount) return 0
  const num = parseFloat(String(amount).replace(/[^0-9.-]/g, ''))
  return isNaN(num) ? 0 : num
}

export default function InfluencerPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [userName, setUserName] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [activeTab, setActiveTab] = useState<
    'overview' | 'campaigns' | 'collaborations' | 'earnings' | 'messages'
  >('overview')

  const [campaigns, setCampaigns] = useState<InfluencerCampaign[]>([])
  const [collaborations, setCollaborations] = useState<InfluencerCollaboration[]>([])
  const [earnings, setEarnings] = useState<InfluencerEarning[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [campaignForm, setCampaignForm] = useState({
    brand_name: '',
    campaign_name: '',
    platform: 'Instagram' as InfluencerCampaign['platform'],
    content_type: 'Reel' as InfluencerCampaign['content_type'],
    status: 'Assigned' as InfluencerCampaign['status'],
    deadline: '',
    deliverables: '',
    rate: '',
    notes: '',
  })

  const [collaborationForm, setCollaborationForm] = useState({
    collaborator_name: '',
    collaborator_handle: '',
    collaboration_type: 'Paid' as InfluencerCollaboration['collaboration_type'],
    status: 'Proposed' as InfluencerCollaboration['status'],
    notes: '',
  })

  const [earningForm, setEarningForm] = useState({
    campaign_name: '',
    brand_name: '',
    amount_earned: '',
    source: '',
    paid: false,
    paid_at: '',
    description: '',
  })

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || !isInfluencerEmail(user.email)) { router.replace('/login'); return }
      setUserEmail(user.email?.toLowerCase().trim() || '')
      setUserName((user.user_metadata?.full_name as string) || user.email?.split('@')[0] || 'Influencer')
      setAuthorized(true); setChecking(false)
    }
    checkAuth()
  }, [router])

  const loadData = async () => {
    setLoading(true)
    const ue = userEmail.toLowerCase().trim()
    const [cR, colR, eR] = await Promise.all([
      supabase.from('instagram_influencer_campaigns').select('*').eq('influencer_email', ue).order('created_at', { ascending: false }),
      supabase.from('instagram_influencer_collaborations').select('*').eq('influencer_email', ue).order('created_at', { ascending: false }),
      supabase.from('instagram_influencer_earnings').select('*').eq('influencer_email', ue).order('created_at', { ascending: false }),
    ])
    if (!cR.error && cR.data) setCampaigns(cR.data as InfluencerCampaign[])
    if (!colR.error && colR.data) setCollaborations(colR.data as InfluencerCollaboration[])
    if (!eR.error && eR.data) setEarnings(eR.data as InfluencerEarning[])
    setLoading(false)
  }

  useEffect(() => {
    if (!authorized) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      const ue = userEmail.toLowerCase().trim()
      const [cR, colR, eR] = await Promise.all([
        supabase.from('instagram_influencer_campaigns').select('*').eq('influencer_email', ue).order('created_at', { ascending: false }),
        supabase.from('instagram_influencer_collaborations').select('*').eq('influencer_email', ue).order('created_at', { ascending: false }),
        supabase.from('instagram_influencer_earnings').select('*').eq('influencer_email', ue).order('created_at', { ascending: false }),
      ])
      if (!cancelled) {
        if (!cR.error && cR.data) setCampaigns(cR.data as InfluencerCampaign[])
        if (!colR.error && colR.data) setCollaborations(colR.data as InfluencerCollaboration[])
        if (!eR.error && eR.data) setEarnings(eR.data as InfluencerEarning[])
        setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [authorized])

  const handleAddCampaign = async (e: FormEvent) => {
    e.preventDefault(); setSaving(true); setError(''); setMessage('')
    const { error } = await supabase.from('instagram_influencer_campaigns').insert({ influencer_email: userEmail, brand_name: campaignForm.brand_name, campaign_name: campaignForm.campaign_name, platform: campaignForm.platform, content_type: campaignForm.content_type, status: campaignForm.status, deadline: campaignForm.deadline || null, deliverables: campaignForm.deliverables || null, rate: campaignForm.rate || null, notes: campaignForm.notes })
    setSaving(false)
    if (error) { setError(`Failed to add campaign: ${error.message}`); return }
    setMessage(`Campaign "${campaignForm.campaign_name}" added successfully`)
    setCampaignForm({ brand_name: '', campaign_name: '', platform: 'Instagram', content_type: 'Reel', status: 'Assigned', deadline: '', deliverables: '', rate: '', notes: '' })
    loadData()
  }

  const handleCampaignStatusChange = async (campaign: InfluencerCampaign, status: InfluencerCampaign['status']) => {
    const { error } = await supabase.from('instagram_influencer_campaigns').update({ status }).eq('id', campaign.id)
    if (!error) { setCampaigns(prev => prev.map(c => c.id === campaign.id ? { ...c, status } : c)); setMessage(`Campaign status updated to ${status}`) }
  }

  const handleDeleteCampaign = async (campaign: InfluencerCampaign) => {
    if (!window.confirm(`Delete campaign "${campaign.campaign_name}"? This cannot be undone.`)) return
    const { error } = await supabase.from('instagram_influencer_campaigns').delete().eq('id', campaign.id)
    if (!error) { setCampaigns(prev => prev.filter(c => c.id !== campaign.id)); setMessage(`Campaign "${campaign.campaign_name}" deleted`) } else { setError(`Failed to delete campaign: ${error.message}`) }
  }

  const handleAddCollaboration = async (e: FormEvent) => {
    e.preventDefault(); setSaving(true); setError(''); setMessage('')
    const { error } = await supabase.from('instagram_influencer_collaborations').insert({ influencer_email: userEmail, collaborator_name: collaborationForm.collaborator_name, collaborator_handle: collaborationForm.collaborator_handle || null, collaboration_type: collaborationForm.collaboration_type, status: collaborationForm.status, notes: collaborationForm.notes })
    setSaving(false)
    if (error) { setError(`Failed to add collaboration: ${error.message}`); return }
    setMessage(`Collaboration with "${collaborationForm.collaborator_name}" added successfully`)
    setCollaborationForm({ collaborator_name: '', collaborator_handle: '', collaboration_type: 'Paid', status: 'Proposed', notes: '' })
    loadData()
  }

  const handleCollaborationStatusChange = async (collaboration: InfluencerCollaboration, status: InfluencerCollaboration['status']) => {
    const { error } = await supabase.from('instagram_influencer_collaborations').update({ status }).eq('id', collaboration.id)
    if (!error) { setCollaborations(prev => prev.map(c => c.id === collaboration.id ? { ...c, status } : c)) }
  }

  const handleDeleteCollaboration = async (collaboration: InfluencerCollaboration) => {
    if (!window.confirm(`Delete collaboration with "${collaboration.collaborator_name}"? This cannot be undone.`)) return
    const { error } = await supabase.from('instagram_influencer_collaborations').delete().eq('id', collaboration.id)
    if (!error) { setCollaborations(prev => prev.filter(c => c.id !== collaboration.id)); setMessage(`Collaboration with "${collaboration.collaborator_name}" deleted`) }
  }

  const handleAddEarning = async (e: FormEvent) => {
    e.preventDefault(); setSaving(true); setError(''); setMessage('')
    const { error } = await supabase.from('instagram_influencer_earnings').insert({ influencer_email: userEmail, campaign_name: earningForm.campaign_name, brand_name: earningForm.brand_name, amount_earned: earningForm.amount_earned, source: earningForm.source || null, paid: earningForm.paid, paid_at: earningForm.paid_at || null, description: earningForm.description || null })
    setSaving(false)
    if (error) { setError(`Failed to add earning: ${error.message}`); return }
    setMessage(`₹${earningForm.amount_earned} earning added for "${earningForm.campaign_name}"`)
    setEarningForm({ campaign_name: '', brand_name: '', amount_earned: '', source: '', paid: false, paid_at: '', description: '' })
    loadData()
  }

  const handleEarningPaidChange = async (earning: InfluencerEarning, paid: boolean) => {
    const { error } = await supabase.from('instagram_influencer_earnings').update({ paid, paid_at: paid ? new Date().toISOString() : null }).eq('id', earning.id)
    if (!error) { setEarnings(prev => prev.map(e => e.id === earning.id ? { ...e, paid, paid_at: paid ? new Date().toISOString() : null } : e)) }
  }

  const handleDeleteEarning = async (earning: InfluencerEarning) => {
    const { error } = await supabase.from('instagram_influencer_earnings').delete().eq('id', earning.id)
    if (!error) { setEarnings(prev => prev.filter(e => e.id !== earning.id)); setMessage('Earning record deleted') }
  }

  const totalCampaigns = campaigns.length
  const completedCampaigns = campaigns.filter(c => c.status === 'Completed').length
  const inProgressCampaigns = campaigns.filter(c => c.status === 'In Progress').length
  const totalEarned = earnings.reduce((sum, e) => sum + parseAmount(e.amount_earned), 0)
  const totalCollaborations = collaborations.length
  const paidEarnings = earnings.filter(e => e.paid).length

  const statCards = [
    { label: 'Total Campaigns', value: totalCampaigns, icon: Briefcase, accent: 'text-purple-400 bg-purple-500/10' },
    { label: 'Completed', value: completedCampaigns, icon: CheckCircle2, accent: 'text-emerald-400 bg-emerald-500/10' },
    { label: 'In Progress', value: inProgressCampaigns, icon: Play, accent: 'text-amber-400 bg-amber-500/10' },
    { label: 'Amount Earned', value: `₹${totalEarned.toLocaleString('en-IN')}`, icon: Banknote, accent: 'text-pink-400 bg-pink-500/10' },
    { label: 'Collaborations', value: totalCollaborations, icon: UsersRound, accent: 'text-blue-400 bg-blue-500/10' },
    { label: 'Paid Earnings', value: paidEarnings, icon: Wallet, accent: 'text-green-400 bg-green-500/10' },
  ]

  const tabs = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'campaigns', label: 'Brand Campaigns', icon: Camera },
    { id: 'collaborations', label: 'Collaborations', icon: UsersRound },
    { id: 'earnings', label: 'Earnings', icon: Banknote },
    { id: 'messages', label: 'Messages', icon: MessageCircle },
  ] as const
  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-white">
        <div className="flex items-center gap-3 text-white/70">
          <Loader2 className="h-6 w-6 animate-spin text-pink-500" />
          Verifying Instagram Influencer access...
        </div>
      </main>
    )
  }

  if (!authorized) return null

  return (
    <DashboardShell>
      <DashboardHeader
        brandLabel="Brandnest Influence"
        title="Instagram Influencer Dashboard"
        userName={userName}
        roleLabel="Instagram Influencer"
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <WelcomeBanner
          eyebrow="Influencer Workspace"
          title={`Welcome back, ${userName}!`}
          description="Manage your brand campaigns, track collaborations, and monitor earnings from one place."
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
                <ClipboardList className="h-5 w-5 text-pink-500" />
                <h2 className="text-xl font-black text-white">Recent Campaigns</h2>
              </div>
              {loading ? (
                <LoadingState label="Loading campaigns..." />
              ) : campaigns.length === 0 ? (
                <EmptyState icon={ClipboardList} title="No campaigns yet" description="Add your first brand campaign from the Brand Campaigns tab." />
              ) : (
                <div className="mt-6 space-y-4">
                  {campaigns.slice(0, 5).map((campaign) => (
                    <article key={campaign.id} className="rounded-xl border border-white/10 bg-black/25 p-4 transition hover:border-white/20">
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="font-bold text-white">{campaign.campaign_name}</h3>
                        <StatusBadge status={campaign.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/80">
                        <span className="inline-flex items-center gap-1">
                          <UserRound className="h-3.5 w-3.5 text-white/50" />
                          {campaign.brand_name}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Camera className="h-3.5 w-3.5 text-white/50" />
                          {campaign.platform}
                        </span>
                        {campaign.deadline && (
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5 text-white/50" />
                            {formatDate(campaign.deadline)}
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
                <UsersRound className="h-5 w-5 text-blue-400" />
                <h2 className="text-xl font-black text-white">Recent Collaborations</h2>
              </div>
              {loading ? (
                <LoadingState label="Loading collaborations..." />
              ) : collaborations.length === 0 ? (
                <EmptyState icon={UsersRound} title="No collaborations yet" description="Add your first collaboration from the Collaborations tab." />
              ) : (
                <div className="mt-6 space-y-4">
                  {collaborations.slice(0, 5).map((collab) => (
                    <article key={collab.id} className="rounded-xl border border-white/10 bg-black/25 p-4 transition hover:border-white/20">
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="font-bold text-white">{collab.collaborator_name}</h3>
                        <StatusBadge status={collab.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/80">
                        {collab.collaborator_handle && (
                          <span className="inline-flex items-center gap-1">
                            <UserRound className="h-3.5 w-3.5 text-white/50" />
                            @{collab.collaborator_handle}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Target className="h-3.5 w-3.5 text-white/50" />
                          {collab.collaboration_type}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </article>

            <article className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 col-span-2 lg:col-span-3">
              <div className="flex items-center gap-3">
                <Banknote className="h-5 w-5 text-pink-500" />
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
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/50">Avg per Campaign</p>
                  <p className="text-2xl font-black text-white">
                    ₹{(totalCampaigns > 0 ? Math.floor(totalEarned / totalCampaigns) : 0).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
            </article>
          </section>
        )}
        {activeTab === 'campaigns' && (
          <section className="mt-6">
            <form onSubmit={handleAddCampaign} className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 mb-10">
              <div className="flex items-center gap-3 mb-4">
                <Plus className="h-5 w-5 text-pink-500" />
                <h2 className="text-xl font-black text-white">Add New Brand Campaign</h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Brand Name *</span>
                  <input required type="text" value={campaignForm.brand_name} onChange={(e) => setCampaignForm({ ...campaignForm, brand_name: e.target.value })} placeholder="e.g. Nike" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Campaign Name *</span>
                  <input required type="text" value={campaignForm.campaign_name} onChange={(e) => setCampaignForm({ ...campaignForm, campaign_name: e.target.value })} placeholder="e.g. Summer Launch" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Platform</span>
                  <select value={campaignForm.platform} onChange={(e) => setCampaignForm({ ...campaignForm, platform: e.target.value as InfluencerCampaign['platform'] })} className={inputClass}>
                    <option value="Instagram">Instagram</option>
                    <option value="YouTube">YouTube</option>
                    <option value="TikTok">TikTok</option>
                    <option value="Facebook">Facebook</option>
                    <option value="LinkedIn">LinkedIn</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Content Type</span>
                  <select value={campaignForm.content_type} onChange={(e) => setCampaignForm({ ...campaignForm, content_type: e.target.value as InfluencerCampaign['content_type'] })} className={inputClass}>
                    <option value="Reel">Reel</option>
                    <option value="Post">Post</option>
                    <option value="Story">Story</option>
                    <option value="Video">Video</option>
                    <option value="Carousel">Carousel</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Status</span>
                  <select value={campaignForm.status} onChange={(e) => setCampaignForm({ ...campaignForm, status: e.target.value as InfluencerCampaign['status'] })} className={inputClass}>
                    <option value="Assigned">Assigned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Review">Review</option>
                    <option value="Completed">Completed</option>
                    <option value="On Hold">On Hold</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Deadline</span>
                  <input type="datetime-local" value={campaignForm.deadline} onChange={(e) => setCampaignForm({ ...campaignForm, deadline: e.target.value })} className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Deliverables</span>
                  <input type="text" value={campaignForm.deliverables} onChange={(e) => setCampaignForm({ ...campaignForm, deliverables: e.target.value })} placeholder="e.g. 1 Reel, 3 Stories" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Rate (₹)</span>
                  <input type="text" value={campaignForm.rate} onChange={(e) => setCampaignForm({ ...campaignForm, rate: e.target.value })} placeholder="e.g. 15000" className={inputClass} />
                </label>
                <label className="block sm:col-span-2 lg:col-span-3">
                  <span className="text-sm font-semibold text-white/75">Notes</span>
                  <textarea rows={3} value={campaignForm.notes} onChange={(e) => setCampaignForm({ ...campaignForm, notes: e.target.value })} placeholder="Campaign brief, requirements..." className={inputClass} />
                </label>
              </div>
              <button type="submit" disabled={saving} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-pink-500 px-6 py-3 font-bold text-white shadow-[0_20px_60px_rgba(236,72,153,0.3)] transition hover:from-pink-500 hover:to-pink-400 disabled:opacity-60">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {saving ? 'Adding...' : 'Add Campaign'}
              </button>
            </form>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Camera className="h-5 w-5 text-pink-500" />
                <h2 className="text-xl font-black text-white">All Brand Campaigns</h2>
              </div>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/80">{campaigns.length} total</span>
            </div>

            {loading ? (
              <LoadingState label="Loading campaigns..." />
            ) : campaigns.length === 0 ? (
              <EmptyState icon={Camera} title="No brand campaigns yet" description="Add your first brand campaign using the form above." />
            ) : (
              <div className="mt-6 space-y-4">
                {campaigns.map((campaign) => (
                  <article key={campaign.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-white/20">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className="text-lg font-bold text-white">{campaign.campaign_name}</h3>
                          <StatusBadge status={campaign.status} />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/80">
                          {campaign.brand_name && <span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5 text-pink-500" />{campaign.brand_name}</span>}
                          {campaign.platform && <span className="inline-flex items-center gap-1.5"><Camera className="h-3.5 w-3.5 text-pink-500" />{campaign.platform}</span>}
                          {campaign.content_type && <span className="inline-flex items-center gap-1.5"><Play className="h-3.5 w-3.5 text-pink-500" />{campaign.content_type}</span>}
                          {campaign.deliverables && <span className="inline-flex items-center gap-1.5"><ClipboardList className="h-3.5 w-3.5 text-pink-500" />{campaign.deliverables}</span>}
                        </div>
                        {campaign.deadline && (
                          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/80">
                            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-pink-500" />{formatDate(campaign.deadline)}</span>
                          </div>
                        )}
                        {campaign.rate && (
                          <div className="mt-2 flex items-center gap-2 text-sm font-bold text-pink-300"><Banknote className="h-4 w-4" />₹{parseAmount(campaign.rate).toLocaleString('en-IN')}</div>
                        )}
                        {campaign.notes && (
                          <p className="mt-3 rounded-xl border border-white/5 bg-black/25 px-4 py-3 text-sm leading-6 text-white/85">{campaign.notes}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <select value={campaign.status} onChange={(e) => handleCampaignStatusChange(campaign, e.target.value as InfluencerCampaign['status'])} className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm font-semibold text-white outline-none transition focus:border-pink-400">
                          <option value="Assigned">Assigned</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Review">Review</option>
                          <option value="Completed">Completed</option>
                          <option value="On Hold">On Hold</option>
                        </select>
                        <button type="button" onClick={() => handleDeleteCampaign(campaign)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-400/20 bg-red-500/10 text-red-300 transition hover:bg-red-500/20" aria-label={`Delete campaign ${campaign.campaign_name}`}>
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
        {activeTab === 'collaborations' && (
          <section className="mt-6">
            <form onSubmit={handleAddCollaboration} className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 mb-10">
              <div className="flex items-center gap-3 mb-4">
                <Plus className="h-5 w-5 text-blue-500" />
                <h2 className="text-xl font-black text-white">Add New Collaboration</h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Collaborator Name *</span>
                  <input required type="text" value={collaborationForm.collaborator_name} onChange={(e) => setCollaborationForm({ ...collaborationForm, collaborator_name: e.target.value })} placeholder="e.g. @creator_name" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Collaborator Handle</span>
                  <input type="text" value={collaborationForm.collaborator_handle} onChange={(e) => setCollaborationForm({ ...collaborationForm, collaborator_handle: e.target.value })} placeholder="e.g. @creator_handle" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Collaboration Type</span>
                  <select value={collaborationForm.collaboration_type} onChange={(e) => setCollaborationForm({ ...collaborationForm, collaboration_type: e.target.value as InfluencerCollaboration['collaboration_type'] })} className={inputClass}>
                    <option value="Paid">Paid</option>
                    <option value="Barter">Barter</option>
                    <option value="Gifted">Gifted</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Status</span>
                  <select value={collaborationForm.status} onChange={(e) => setCollaborationForm({ ...collaborationForm, status: e.target.value as InfluencerCollaboration['status'] })} className={inputClass}>
                    <option value="Proposed">Proposed</option>
                    <option value="Accepted">Accepted</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </label>
                <label className="block sm:col-span-2 lg:col-span-3">
                  <span className="text-sm font-semibold text-white/75">Notes</span>
                  <textarea rows={3} value={collaborationForm.notes} onChange={(e) => setCollaborationForm({ ...collaborationForm, notes: e.target.value })} placeholder="Collaboration details..." className={inputClass} />
                </label>
              </div>
              <button type="submit" disabled={saving} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-6 py-3 font-bold text-white shadow-[0_20px_60px_rgba(59,130,246,0.3)] transition hover:from-blue-500 hover:to-blue-400 disabled:opacity-60">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {saving ? 'Adding...' : 'Add Collaboration'}
              </button>
            </form>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <UsersRound className="h-5 w-5 text-blue-400" />
                <h2 className="text-xl font-black text-white">All Collaborations</h2>
              </div>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/80">{collaborations.length} total</span>
            </div>

            {loading ? (
              <LoadingState label="Loading collaborations..." />
            ) : collaborations.length === 0 ? (
              <EmptyState icon={UsersRound} title="No collaborations yet" description="Add your first collaboration using the form above." />
            ) : (
              <div className="mt-6 space-y-4">
                {collaborations.map((collab) => (
                  <article key={collab.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-white/20">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className="text-lg font-bold text-white">{collab.collaborator_name}</h3>
                          <StatusBadge status={collab.status} />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/80">
                          {collab.collaborator_handle && <span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5 text-blue-400" />@{collab.collaborator_handle}</span>}
                          <span className="inline-flex items-center gap-1.5"><Target className="h-3.5 w-3.5 text-blue-400" />{collab.collaboration_type}</span>
                        </div>
                        {collab.notes && (
                          <p className="mt-3 rounded-xl border border-white/5 bg-black/25 px-4 py-3 text-sm leading-6 text-white/85">{collab.notes}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <select value={collab.status} onChange={(e) => handleCollaborationStatusChange(collab, e.target.value as InfluencerCollaboration['status'])} className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm font-semibold text-white outline-none transition focus:border-blue-400">
                          <option value="Proposed">Proposed</option>
                          <option value="Accepted">Accepted</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                        <button type="button" onClick={() => handleDeleteCollaboration(collab)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-400/20 bg-red-500/10 text-red-300 transition hover:bg-red-500/20" aria-label={`Delete collaboration ${collab.collaborator_name}`}>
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
                <Plus className="h-5 w-5 text-pink-500" />
                <h2 className="text-xl font-black text-white">Add Earning</h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Campaign Name *</span>
                  <input required type="text" value={earningForm.campaign_name} onChange={(e) => setEarningForm({ ...earningForm, campaign_name: e.target.value })} placeholder="e.g. Summer Launch" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Brand Name *</span>
                  <input required type="text" value={earningForm.brand_name} onChange={(e) => setEarningForm({ ...earningForm, brand_name: e.target.value })} placeholder="e.g. Nike" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Amount (₹) *</span>
                  <input required type="text" value={earningForm.amount_earned} onChange={(e) => setEarningForm({ ...earningForm, amount_earned: e.target.value })} placeholder="e.g. 15000" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Source</span>
                  <input type="text" value={earningForm.source} onChange={(e) => setEarningForm({ ...earningForm, source: e.target.value })} placeholder="e.g. Brand Payment" className={inputClass} />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-white/75">Paid</span>
                  <input type="checkbox" checked={earningForm.paid} onChange={(e) => setEarningForm({ ...earningForm, paid: e.target.checked })} className="mt-1 rounded-xl border-white/30 bg-black/40 text-pink-500 focus:ring-pink-500" />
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
              <button type="submit" disabled={saving} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-pink-500 px-6 py-3 font-bold text-white shadow-[0_20px_60px_rgba(236,72,153,0.3)] transition hover:from-pink-500 hover:to-pink-400 disabled:opacity-60">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {saving ? 'Adding...' : 'Add Earning'}
              </button>
            </form>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Banknote className="h-5 w-5 text-pink-500" />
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
                          <h3 className="text-lg font-bold text-white">{earning.campaign_name}</h3>
                          {earning.paid ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">Paid</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">Pending</span>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/80">
                          {earning.brand_name && <span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5 text-pink-500" />{earning.brand_name}</span>}
                          {earning.source && <span className="inline-flex items-center gap-1.5"><Briefcase className="h-3.5 w-3.5 text-pink-500" />{earning.source}</span>}
                          {earning.paid_at && <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-pink-500" />{formatDate(earning.paid_at)}</span>}
                        </div>
                        <div className="mt-2 flex items-center gap-2 text-sm font-bold text-pink-300"><Banknote className="h-4 w-4" />₹{parseAmount(earning.amount_earned).toLocaleString('en-IN')}</div>
                        {earning.description && (
                          <p className="mt-3 rounded-xl border border-white/5 bg-black/25 px-4 py-3 text-sm leading-6 text-white/85">{earning.description}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button type="button" onClick={() => handleEarningPaidChange(earning, !earning.paid)} className={`flex h-9 w-9 items-center justify-center rounded-xl border px-2 py-2 text-sm font-semibold transition ${earning.paid ? 'border-emerald-400/20 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20' : 'border-amber-400/20 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'}`}>
                          {earning.paid ? <CheckCircle2 className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        </button>
                        <button type="button" onClick={() => handleDeleteEarning(earning)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-400/20 bg-red-500/10 text-red-300 transition hover:bg-red-500/20" aria-label={`Delete earning ${earning.campaign_name}`}>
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
                <MessageCircle className="h-5 w-5 text-pink-500" />
                <h2 className="text-xl font-black text-white">Messages</h2>
              </div>
              <p className="mt-4 text-sm text-white/60">
                Send and receive messages with brands and collaborators about your influencer campaigns.
              </p>
              <div className="mt-8 rounded-xl border border-white/10 bg-black/25 p-6 text-center text-white/50">
                <p>Message center coming soon - connect with brands about your campaigns.</p>
              </div>
            </div>
          </section>
        )}

      </div>
    </DashboardShell>
  )
}
