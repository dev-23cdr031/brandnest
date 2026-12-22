'use client'

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import Link from 'next/link'
import { Loader2, Send, Sparkles, X, RotateCcw } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { isAdminEmail } from '@/lib/roles'

export default function FloatingAdminAssistant() {
  const [visible, setVisible] = useState(false)
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState('')
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([])
  const [draft, setDraft] = useState('')
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [retryQuestion, setRetryQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const authenticatedUserId = useRef<string | null>(null)
  const sessionGeneration = useRef(0)

  useEffect(() => {
    let active = true
    const updateSession = (session: { access_token: string; user: { id: string; email?: string } } | null) => {
      if (!active) return
      if (session?.access_token && isAdminEmail(session.user.email)) {
        if (authenticatedUserId.current !== session.user.id) {
          sessionGeneration.current += 1
          setMessages([])
          setDraft('')
          setConversationId(null)
          setRetryQuestion('')
          setError('')
          setLoading(false)
          setOpen(false)
        }
        authenticatedUserId.current = session.user.id
        setToken(session.access_token)
        setVisible(true)
      } else {
        sessionGeneration.current += 1
        authenticatedUserId.current = null
        setToken('')
        setVisible(false)
        setOpen(false)
        setMessages([])
        setDraft('')
        setConversationId(null)
        setRetryQuestion('')
        setError('')
        setLoading(false)
      }
    }
    supabase.auth.getSession()
      .then(({ data, error: sessionError }) => updateSession(sessionError ? null : data.session))
      .catch(() => updateSession(null))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => updateSession(session))
    return () => { active = false; subscription.unsubscribe() }
  }, [])

  async function askQuestion(question: string, retry = false, action?: 'briefing') {
    if (!token) return
    const requestGeneration = sessionGeneration.current
    setLoading(true)
    setError('')
    setRetryQuestion(question)
    if (!retry) setMessages(current => [...current, { role: 'user', content: question }])
    try {
      const response = await fetch('/api/admin/ai-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: question, ...(action ? { action } : {}), range: 'today', ...(conversationId ? { conversationId } : {}) }),
      })
      const payload = await response.json().catch(() => ({}))
      if (requestGeneration !== sessionGeneration.current) return
      if (typeof payload.conversationId === 'string') setConversationId(payload.conversationId)
      if (!response.ok) throw new Error(payload.error?.message || 'Copilot unavailable')
      setMessages(current => [...current, { role: 'assistant', content: payload.answer }])
      setRetryQuestion('')
      setDraft('')
    } catch (caught) {
      if (requestGeneration === sessionGeneration.current) setError(caught instanceof Error ? caught.message : 'Copilot unavailable')
    } finally {
      if (requestGeneration === sessionGeneration.current) setLoading(false)
    }
  }

  function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void askQuestion(draft)
  }

  if (!visible) return null

  return (
    <div className="fixed bottom-4 right-4 z-[70] print:hidden sm:bottom-6 sm:right-6">
      {open && (
        <section className="mb-3 w-[min(340px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-white/10 bg-[#111]/95 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-red-400" /><span className="text-sm font-black">Brandnest AI</span></div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant" className="grid h-8 w-8 place-items-center rounded-lg text-white/50 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
          </div>
          <div className="max-h-72 space-y-3 overflow-y-auto p-4">
            {messages.map((message, index) => <p key={`${index}-${message.role}`} className={`rounded-lg p-2.5 text-xs leading-relaxed ${message.role === 'user' ? 'ml-6 bg-white/[0.05] text-white/65' : 'mr-3 bg-red-500/[0.07] text-white/85'}`}>{message.content}</p>)}
            {loading && <div className="flex items-center gap-2 text-xs text-white/60"><Loader2 className="h-4 w-4 animate-spin text-red-400" /> Preparing verified answer</div>}
            {error && <p className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200">{error}</p>}
            {!messages.length && !loading && !error && <p className="text-xs leading-relaxed text-white/50">Ask about verified operational data, or request today’s briefing.</p>}
          </div>
          <form onSubmit={submitQuestion} className="space-y-2 border-t border-white/10 p-3">
            {retryQuestion && error && <button type="button" onClick={() => void askQuestion(retryQuestion, true)} disabled={loading} className="inline-flex items-center gap-1.5 text-xs font-bold text-red-300 disabled:opacity-50"><RotateCcw className="h-3 w-3" /> Retry last question</button>}
            <div className="flex gap-2">
              <input value={draft} onChange={event => setDraft(event.target.value)} maxLength={500} placeholder="Ask a question…" aria-label="Ask Brandnest AI" className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs text-white outline-none placeholder:text-white/35 focus:border-red-400/50" />
              <button type="submit" disabled={loading || !draft.trim()} aria-label="Send question" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-600 text-white disabled:opacity-40"><Send className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => void askQuestion('Give me a briefing for today', false, 'briefing')} disabled={loading} className="rounded-xl bg-white/[0.06] px-3 py-2.5 text-xs font-black hover:bg-white/10 disabled:opacity-50">Today’s briefing</button>
              <Link href="/admin/ai" className="rounded-xl border border-white/10 px-3 py-2.5 text-center text-xs font-black text-white/70 hover:bg-white/5 hover:text-white">Open centre</Link>
            </div>
            <p className="text-[0.62rem] leading-relaxed text-white/40">Your sanitized question is sent to Gemini with aggregate-only data; common emails and phones are redacted. No database PII or prior message text/assistant replies are sent.</p>
          </form>
        </section>
      )}
      <button type="button" onClick={() => setOpen(value => !value)} aria-label={open ? 'Close Brandnest AI' : 'Open Brandnest AI'} className="ml-auto grid h-14 w-14 place-items-center rounded-full border border-red-400/40 bg-red-600 text-white shadow-[0_16px_50px_rgba(220,38,38,0.35)] transition hover:-translate-y-0.5 hover:bg-red-500">
        {open ? <X className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
      </button>
    </div>
  )
}
