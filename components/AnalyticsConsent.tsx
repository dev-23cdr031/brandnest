'use client'

import { Analytics, type BeforeSend } from '@vercel/analytics/next'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CONSENT_KEY, SESSION_KEY, analyticsEnabled, privacySignalEnabled, setAnalyticsEnabled, type ConsentChoice } from '@/lib/analytics/client'
import { watchAnalyticsEligibility } from '@/lib/analytics/eligibility'
import { publicAnalyticsPath, startBrowserTracker } from '@/lib/analytics/tracker'
import { isAdminEmail } from '@/lib/roles'

let analyticsActive = false

const beforeSend: BeforeSend = (event) => {
  if (!analyticsActive || !analyticsEnabled()) return null
  try {
    if (localStorage.getItem(CONSENT_KEY) !== 'accepted') return null
    const url = new URL(event.url, location.origin)
    if (url.origin !== location.origin || !publicAnalyticsPath(url.pathname) || !publicAnalyticsPath(location.pathname)) return null
    url.search = ''
    url.hash = ''
    return { ...event, url: url.toString() }
  } catch { return null }
}

const noToken = async () => undefined

export function AnalyticsConsent() {
  const pathname = usePathname()
  const publicPath = publicAnalyticsPath(pathname || '')
  const [choice, setChoice] = useState<ConsentChoice | null>(null)
  const [active, setActive] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [privacySignal, setPrivacySignal] = useState(false)
  const eligibility = useRef(false)
  const choiceRef = useRef<ConsentChoice | null>(null)
  const revision = useRef(0)
  const requests = useRef<Promise<void>>(Promise.resolve())

  const update = useCallback(async (next: ConsentChoice, persist = true) => {
    const current = ++revision.current
    analyticsActive = false
    setAnalyticsEnabled(false)
    setActive(false)
    setPending(true)
    setError('')
    if (next === 'rejected' || privacySignalEnabled()) {
      next = 'rejected'
      try {
        localStorage.setItem(CONSENT_KEY, next)
        sessionStorage.removeItem(SESSION_KEY)
      } catch { /* storage unavailable: tracking remains disabled */ }
      choiceRef.current = next
      setChoice(next)
    }
    if (next === 'accepted') {
      try {
        if (persist) localStorage.setItem(CONSENT_KEY, next)
        if (localStorage.getItem(CONSENT_KEY) !== next) throw new Error('Storage unavailable')
        choiceRef.current = next
        setChoice(next)
      } catch {
        setError('Analytics could not be enabled. Please try again.')
        setPending(false)
        return
      }
      if (!eligibility.current) {
        setPending(false)
        setSettingsOpen(false)
        return
      }
    }
    try {
      const request = requests.current.then(async () => {
        const response = await fetch('/api/analytics/consent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ granted: next === 'accepted' }),
        })
        if (!response.ok) throw new Error('Consent request failed')
        const result = await response.json() as { granted?: boolean }
        if (result.granted !== (next === 'accepted')) throw new Error('Consent not confirmed')
      })
      requests.current = request.catch(() => {})
      await request
      if (current !== revision.current) return
      if (next === 'accepted' && privacySignalEnabled()) {
        next = 'rejected'
        setPrivacySignal(true)
        try {
          localStorage.setItem(CONSENT_KEY, next)
          sessionStorage.removeItem(SESSION_KEY)
        } catch { /* tracking remains disabled */ }
        choiceRef.current = next
        setChoice(next)
        const revoke = requests.current.then(async () => {
          const response = await fetch('/api/analytics/consent', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ granted: false }),
          })
          if (!response.ok) throw new Error('Consent request failed')
        })
        requests.current = revoke.catch(() => {})
        await revoke
        return
      }
      if (next === 'accepted' && eligibility.current && !privacySignalEnabled()) {
        if (localStorage.getItem(CONSENT_KEY) !== next) throw new Error('Storage unavailable')
        analyticsActive = true
        setAnalyticsEnabled(true)
        setChoice(next)
        setActive(true)
      }
      setSettingsOpen(false)
    } catch {
      if (current === revision.current) setError(next === 'accepted' ? 'Analytics could not be enabled. Please try again.' : 'Analytics is disabled in this browser, but the server could not confirm your choice. Please try again.')
    } finally {
      if (current === revision.current) setPending(false)
    }
  }, [])

  useEffect(() => {
    let stopped = false
    let watcher: ReturnType<typeof watchAnalyticsEligibility> | undefined
    void import('@/lib/supabase').then(({ supabase }) => {
      if (stopped) return
      watcher = watchAnalyticsEligibility(supabase.auth, isAdminEmail, (allowed) => {
        eligibility.current = allowed
        if (!allowed) {
          analyticsActive = false
          setAnalyticsEnabled(false)
          setActive(false)
        }
        if (allowed && choiceRef.current === 'accepted') void update('accepted', false)
      })
    }).catch(() => { /* An unavailable auth client leaves analytics disabled. */ })
    const recheck = () => watcher?.recheck()
    window.addEventListener('focus', recheck)
    return () => {
      stopped = true
      window.removeEventListener('focus', recheck)
      watcher?.stop()
    }
  }, [update])

  useEffect(() => {
    const revisionRef = revision
    const sync = () => {
      let saved: string | null = null
      try { saved = localStorage.getItem(CONSENT_KEY) } catch { /* tracking remains disabled */ }
      const signal = privacySignalEnabled()
      setPrivacySignal(signal)
      if (signal) {
        void update('rejected')
      } else if (saved === 'accepted') {
        void update('accepted', false)
      } else {
        revisionRef.current++
        analyticsActive = false
        setAnalyticsEnabled(false)
        setActive(false)
        setPending(false)
        choiceRef.current = saved === 'rejected' ? 'rejected' : null
        setChoice(choiceRef.current)
      }
    }
    sync()
    const onStorage = (event: StorageEvent) => { if (!event.key || event.key === CONSENT_KEY) sync() }
    const onFocus = () => { if (privacySignalEnabled()) sync() }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', onFocus)
    return () => {
      revisionRef.current++
      analyticsActive = false
      setAnalyticsEnabled(false)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', onFocus)
    }
  }, [update])

  useEffect(() => {
    if (!active || !publicPath) return
    return startBrowserTracker(publicPath, noToken)
  }, [active, publicPath])

  if (!publicPath) return null
  return (
    <>
      {active && process.env.NODE_ENV === 'production' && <Analytics beforeSend={beforeSend} />}
      <div data-analytics-consent className="fixed bottom-4 left-4 z-[100] max-w-sm">
        {(choice === null || settingsOpen || error) ? (
          <div role="region" aria-label="Analytics preferences" className="rounded-xl border border-white/20 bg-gray-950 p-4 text-sm text-white shadow-xl">
            <p className="font-semibold">Analytics preferences</p>
            <p className="mt-2 text-gray-300">Optional anonymous analytics help us improve this site. No tracking occurs unless you allow it. You can change your choice anytime.</p>
            <p className="mt-2 text-gray-300">Analytics is paused for signed-in administrators and when account status cannot be verified.</p>
            <p className="mt-2 text-gray-300"><Link className="underline" href="/privacy-policy">Privacy policy</Link> · <Link className="underline" href="/cookie-policy">Cookie policy</Link></p>
            {privacySignal && <p className="mt-2">Your browser privacy signal is enabled, so analytics is disabled.</p>}
            {error && <p role="alert" className="mt-2 text-red-300">{error}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={pending || privacySignal} onClick={() => void update('accepted')} className="rounded bg-red-600 px-3 py-2 font-semibold disabled:opacity-50">Allow analytics</button>
              <button type="button" disabled={pending} onClick={() => void update('rejected')} className="rounded border border-white/40 px-3 py-2 disabled:opacity-50">Reject analytics</button>
              {choice && !error && <button type="button" onClick={() => setSettingsOpen(false)} className="px-2 py-2">Close</button>}
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setSettingsOpen(true)} className="rounded-full border border-white/30 bg-gray-950 px-3 py-2 text-xs text-white shadow-lg">Analytics settings</button>
        )}
      </div>
    </>
  )
}
