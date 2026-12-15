'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, CalendarDays, Clock3, LockKeyhole, ShieldCheck, Video } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { validJoinResult, type JoinResult } from './join-result'

type Room = {
  title: string
  startsAt: string
  durationMinutes: number
  status: 'scheduled' | 'cancelled'
  hasPassword: boolean
}
type JitsiInstance = { dispose: () => void; addListener: (event: string, callback: () => void) => void }
type JitsiConstructor = new (domain: string, options: {
  roomName: string
  jwt: string
  parentNode: HTMLElement
  width: string
  height: string
  userInfo: { displayName: string }
}) => JitsiInstance

declare global {
  interface Window { JitsiMeetExternalAPI?: JitsiConstructor }
}

const inputClass = 'mt-2 w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-red-400 focus:ring-2 focus:ring-red-500/30'

function messageFrom(data: unknown, fallback: string) {
  if (data && typeof data === 'object' && 'error' in data) {
    const error = data.error
    if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') return error.message
  }
  return fallback
}

function VideoFrame({ credentials, displayName, onLeave, onError }: {
  credentials: JoinResult
  displayName: string
  onLeave: () => void
  onError: (message: string) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onLeave, onError })
  useEffect(() => { callbacks.current = { onLeave, onError } }, [onLeave, onError])

  useEffect(() => {
    let active = true
    let instance: JitsiInstance | undefined
    let script: HTMLScriptElement | undefined
    const start = () => {
      if (!active || !container.current) return
      if (!window.JitsiMeetExternalAPI) {
        callbacks.current.onError('The meeting provider could not be loaded. Please try again.')
        return
      }
      try {
        instance = new window.JitsiMeetExternalAPI('8x8.vc', {
          roomName: `${credentials.appId}/${credentials.roomName}`,
          jwt: credentials.jwt,
          parentNode: container.current,
          width: '100%',
          height: '100%',
          userInfo: { displayName },
        })
        instance.addListener('readyToClose', () => callbacks.current.onLeave())
      } catch {
        callbacks.current.onError('The meeting provider could not start. Please try again.')
      }
    }

    // Load only from the fixed JaaS origin; the application ID is validated before use.
    script = document.createElement('script')
    script.src = `https://8x8.vc/${credentials.appId}/external_api.js`
    script.async = true
    script.onload = start
    script.onerror = () => { if (active) callbacks.current.onError('The meeting provider could not be loaded. Check your connection and try again.') }
    document.head.appendChild(script)
    return () => {
      active = false
      script?.remove()
      instance?.dispose()
    }
  }, [credentials, displayName])

  return <div ref={container} className="h-[70vh] min-h-[420px] overflow-hidden rounded-2xl bg-black" aria-label="Meeting video" />
}

export function MeetRoom({ id }: { id: string }) {
  const [room, setRoom] = useState<Room | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [joining, setJoining] = useState(false)
  const [credentials, setCredentials] = useState<JoinResult | null>(null)
  const [joinedName, setJoinedName] = useState('')
  const joinRequest = useRef<AbortController | null>(null)

  useEffect(() => () => joinRequest.current?.abort(), [])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(`/api/meet/rooms/${encodeURIComponent(id)}`, { signal: controller.signal, cache: 'no-store' })
        const data = await response.json().catch(() => null)
        if (!response.ok) throw new Error(messageFrom(data, 'This meeting could not be found.'))
        setRoom(data.meeting as Room)
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load this meeting.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [id])

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = displayName.trim()
    if (!name || joining) return
    const controller = new AbortController()
    joinRequest.current = controller
    setJoining(true)
    setError('')
    try {
      const { data } = await supabase.auth.getSession()
      if (controller.signal.aborted) return
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (data.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`
      const response = await fetch(`/api/meet/rooms/${encodeURIComponent(id)}/join`, {
        method: 'POST', headers, signal: controller.signal, body: JSON.stringify({ displayName: name, ...(password ? { password } : {}) }),
      })
      const result: unknown = await response.json().catch(() => null)
      if (!response.ok) throw new Error(messageFrom(result, 'Unable to join this meeting.'))
      if (!validJoinResult(result)) throw new Error('The meeting provider returned an invalid configuration.')
      setJoinedName(name)
      setPassword('')
      setCredentials(result)
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to join this meeting. Please try again.')
    } finally {
      if (!controller.signal.aborted) setJoining(false)
      if (joinRequest.current === controller) joinRequest.current = null
    }
  }

  return (
    <main className="min-h-screen bg-[#0b0b0c] text-[#f5f2ef]">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
          <Link href="/" className="flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-red-400">
            <Image src="/brandnest-logo.png" alt="" width={38} height={38} className="rounded-full" />
            <span className="text-sm font-bold tracking-tight">brandnest <span className="font-normal text-white/50">/ meet</span></span>
          </Link>
          <Link href="/dashboard/meet" className="text-sm font-medium text-white/65 hover:text-white focus-visible:outline-2 focus-visible:outline-red-400">Your meetings <span aria-hidden="true">↗</span></Link>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16">
        {credentials ? (
          <section aria-label="Meeting">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">Brandnest Meet</p><h1 className="mt-2 text-2xl font-semibold text-[#f5f2ef]">{room?.title}</h1></div>
              <span className="text-sm text-white/60">{credentials.host ? 'Joining as host' : 'Joining as guest'}</span>
            </div>
            <VideoFrame credentials={credentials} displayName={joinedName} onLeave={() => setCredentials(null)} onError={(message) => { setCredentials(null); setError(message) }} />
            <p className="mt-4 text-sm text-white/55">Camera, microphone, screen sharing and any waiting room are managed by the meeting provider. Allow permissions in your browser when prompted.</p>
          </section>
        ) : (
          <div className="grid gap-10 lg:grid-cols-[1fr_420px] lg:gap-20">
            <section className="max-w-xl">
              <Link href="/" className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white"><ArrowLeft size={16} /> Back to Brandnest</Link>
              <div className="mt-12 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-400/20 bg-red-500/10 text-red-400"><Video size={22} /></div>
              <p className="mt-8 text-xs font-bold uppercase tracking-[0.22em] text-red-400">A space to connect</p>
              <h1 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-tight text-[#f5f2ef] sm:text-5xl">{room?.title || 'Meeting details.'}</h1>
              <p className="mt-5 max-w-md text-base leading-7 text-white/60">View the schedule below. All video joining is unavailable pending secure admission; invitation links cannot currently start calls.</p>
              {room && <div className="mt-10 flex flex-wrap gap-x-7 gap-y-3 border-t border-white/10 pt-6 text-sm text-white/70">
                <span className="flex items-center gap-2"><CalendarDays size={16} className="text-red-400" />{new Date(room.startsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
                <span className="flex items-center gap-2"><Clock3 size={16} className="text-red-400" />{room.durationMinutes} min</span>
              </div>}
            </section>
            <section className="rounded-3xl border border-white/10 bg-[#151516] p-6 shadow-2xl shadow-black/30 sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">Video joining unavailable</p>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight text-[#f5f2ef]">Secure admission pending.</h2>
              <p id="joining-unavailable" className="mt-2 text-sm leading-6 text-white/70">All video joining is currently disabled. This invitation link cannot start a call while secure admission is pending.</p>
              {loading ? <p role="status" className="mt-8 text-sm text-white/70">Loading meeting details…</p> : room && room.status !== 'cancelled' ? (
                <form onSubmit={join} className="mt-8">
                  <fieldset disabled aria-describedby="joining-unavailable" className="space-y-5 opacity-60">
                  <label className="block text-sm font-medium text-white/85">Display name<input className={inputClass} value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={100} required autoComplete="name" placeholder="How should we call you?" /></label>
                  {room.hasPassword && <label className="block text-sm font-medium text-white/85">Meeting password<input className={inputClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="off" placeholder="Enter meeting password" /></label>}
                  {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
                  <button disabled className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 disabled:cursor-not-allowed disabled:opacity-50">Video joining unavailable <Video size={16} /></button>
                  </fieldset>
                </form>
              ) : <p role="alert" className="mt-8 text-sm text-red-200">{room?.status === 'cancelled' ? 'This meeting has been cancelled.' : error || 'Meeting unavailable.'}</p>}
              <div className="mt-7 space-y-3 border-t border-white/10 pt-6 text-xs leading-5 text-white/55">
                <p className="flex gap-2"><ShieldCheck size={16} className="shrink-0 text-red-400" /> Secure admission must be verified before joining can be enabled.</p>
                <p className="flex gap-2"><LockKeyhole size={16} className="shrink-0 text-red-400" /> No camera or microphone access is requested while joining is unavailable.</p>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  )
}
