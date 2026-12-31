'use client'

import { useEffect, useState } from 'react'
import { Inbox, RefreshCw } from 'lucide-react'
import { supabase } from '@/lib/supabase'

type CustomerMessage = {
  id: string
  created_at: string
  source: 'contact' | 'wizard'
  name: string
  email: string
  phone: string
  company: string
  audience: string
  service: string
  budget: string
  deadline: string
  description: string
  attachment_path: string | null
  attachment_name: string | null
}

export function CustomerMessages() {
  const [messages, setMessages] = useState<CustomerMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [downloading, setDownloading] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function loadMessages() {
      setLoading(true)
      setError('')
      const { data, error } = await supabase
        .from('customer_messages')
        .select('id, created_at, source, name, email, phone, company, audience, service, budget, deadline, description, attachment_path, attachment_name')
        .order('created_at', { ascending: false })
      if (cancelled) return
      if (error) {
        setError(`Unable to load customer messages: ${error.message}`)
      } else {
        setMessages(data as CustomerMessage[])
      }
      setLoading(false)
    }
    void loadMessages()
    return () => { cancelled = true }
  }, [refresh])

  const downloadAttachment = async (message: CustomerMessage) => {
    if (!message.attachment_path) return
    setError('')
    setDownloading(message.id)
    const { data, error } = await supabase.storage
      .from('customer-message-attachments')
      .createSignedUrl(message.attachment_path, 60, { download: message.attachment_name || 'attachment' })
    setDownloading(null)
    if (error) {
      setError(`Unable to download attachment: ${error.message}`)
      return
    }
    window.location.assign(data.signedUrl)
  }

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-white">Customer Messages</h2>
          <p className="mt-1 text-sm text-white/75">Project inquiries received through the contact page.</p>
        </div>
        <button
          type="button"
          onClick={() => setRefresh((value) => value + 1)}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white/90 hover:bg-white/10 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && <p role="alert" className="mt-6 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>}
      {loading ? (
        <p className="mt-8 text-sm text-white/75">Loading customer messages...</p>
      ) : !error && messages.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-white/15 bg-white/[0.05] p-10 text-center">
          <Inbox className="mx-auto h-10 w-10 text-white/50" />
          <p className="mt-4 font-semibold text-white/85">No customer messages yet.</p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {messages.map((message) => (
            <article key={message.id} className="rounded-3xl border border-white/15 bg-white/[0.06] p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-white">{message.name}</h3>
                  <p className="mt-1 break-all text-sm text-white/85">{message.email}</p>
                </div>
                <div className="text-sm text-white/75 sm:text-right">
                  <p className="text-white/90">{new Date(message.created_at).toLocaleString('en-IN')}</p>
                  <p className="text-white/90">{message.source === 'wizard' ? 'Project wizard' : 'Contact form'}</p>
                </div>
              </div>
              <dl className="mt-5 grid gap-3 text-sm text-white/85 sm:grid-cols-2">
                {([
                  ['Phone', message.phone],
                  ['Company', message.company],
                  ['Customer type', message.audience],
                  ['Service', message.service],
                  ['Budget', message.budget],
                  ['Deadline', message.deadline],
                ] as const).filter(([, value]) => value).map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="font-semibold text-white/75">{label}</dt>
                    <dd className="mt-1 break-words">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-5 whitespace-pre-wrap break-words text-sm leading-6 text-white/90">{message.description}</p>
              {message.attachment_path && (
                <button
                  type="button"
                  disabled={downloading !== null}
                  onClick={() => void downloadAttachment(message)}
                  className="mt-4 rounded-full border border-red-400/30 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                >
                  {downloading === message.id ? 'Preparing download...' : `Download ${message.attachment_name || 'attachment'}`}
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
