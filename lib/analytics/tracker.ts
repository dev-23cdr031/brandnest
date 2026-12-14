'use client'

import { services } from '@/lib/services'
import { ANALYTICS_EVENT, SESSION_KEY, analyticsEnabled } from './client'
import type { AnalyticsEvent, AnalyticsSettings, DeviceInfo, EventType } from './types'

const PUBLIC_PATHS = new Set(['/', '/about', '/team', '/services', '/products', '/contact', '/careers', '/login', '/signup', '/hackathon-winners', '/privacy-policy', '/cookie-policy', '/terms-of-service', ...services.map((service) => `/services/${service.slug}`)])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const IDLE_MS = 60_000
const SESSION_MS = 30 * 60_000
const MAX_QUEUE = 160
const DATA_KEYS = new Set(['active_seconds', 'duration_seconds', 'depth', 'milestone', 'direction', 'speed', 'scroll_seconds', 'section', 'visible_seconds', 'element', 'tag', 'kind', 'x', 'y', 'element_x', 'element_y', 'viewport_width', 'viewport_height', 'document_height', 'form', 'field', 'category', 'name', 'lcp', 'inp', 'cls', 'load_ms', 'status'])
type Bootstrap = { session_id: string; visitor_id: string; settings: AnalyticsSettings }
type NetworkNavigator = Navigator & { connection?: { effectiveType?: string; type?: string } }
type TimingEntry = PerformanceEntry & { value?: number; hadRecentInput?: boolean; interactionId?: number }

export function publicAnalyticsPath(path: string): string | null {
  const normalized = path.split(/[?#]/, 1)[0].replace(/\/$/, '') || '/'
  return PUBLIC_PATHS.has(normalized) ? normalized : null
}

export function describeDevice(nav: Navigator = navigator): DeviceInfo {
  const ua = nav.userAgent
  const match = (pattern: RegExp) => ua.match(pattern)?.[1]?.replace(/_/g, '.') || 'Unknown'
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Unknown'
  const browserVersion = browser === 'Edge' ? match(/Edg\/([\d.]+)/) : browser === 'Opera' ? match(/OPR\/([\d.]+)/) : browser === 'Firefox' ? match(/Firefox\/([\d.]+)/) : browser === 'Chrome' ? match(/Chrome\/([\d.]+)/) : browser === 'Safari' ? match(/Version\/([\d.]+)/) : 'Unknown'
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)
  const os = ipad ? 'iPadOS' : /iPhone|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows NT/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Unknown'
  // Do not claim a precise Windows version from the compatibility user agent.
  const osVersion = /iOS|iPadOS/.test(os) ? match(/OS ([\d_]+)/) : os === 'Android' ? match(/Android ([\d.]+)/) : os === 'macOS' ? match(/Mac OS X ([\d_]+)/) : 'Unknown'
  let timezone = 'Unknown'
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unknown' } catch { /* unavailable */ }
  return { category: ipad || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'tablet' : /Mobile|iPhone|iPod/.test(ua) ? 'mobile' : 'desktop', browser, browser_version: browserVersion, os, os_version: osVersion, brand: 'Unknown', model: 'Unknown', screen: `${screen.width}x${screen.height}`, viewport: `${innerWidth}x${innerHeight}`, orientation: innerWidth > innerHeight ? 'landscape' : 'portrait', language: nav.language || 'Unknown', timezone, touch: nav.maxTouchPoints > 0, network: (nav as NetworkNavigator).connection?.effectiveType || 'Unknown' }
}

function consentAllowed() {
  return analyticsEnabled()
}

function safeReferrer() {
  try { return document.referrer ? new URL(document.referrer).origin : '' } catch { return '' }
}

function keyFor(element: Element, group: string) {
  const annotated = element.getAttribute('data-analytics-id')
  if (annotated && /^[a-z][a-z0-9_-]{0,47}$/.test(annotated)) return annotated
  const index = Array.from(document.querySelectorAll(group)).indexOf(element)
  return `${element.tagName.toLowerCase()}-${Math.max(0, index)}`
}

function isPrivate(element: Element) {
  return Boolean(element.closest('[data-analytics-private], [contenteditable="true"], [data-analytics-consent]'))
}

/** One controller per public page, keeping the server-owned session across client navigation. */
export function startBrowserTracker(pathname: string, getToken: () => Promise<string | undefined>) {
  const path = publicAnalyticsPath(pathname)
  if (!path || !consentAllowed() || typeof crypto.randomUUID !== 'function') return () => {}
  let disposed = false
  let ready = false
  let sessionId = ''
  let settings: AnalyticsSettings | null = null
  let pageId = crypto.randomUUID()
  let queue: AnalyticsEvent[] = []
  let flushing = false
  let lastInteraction = Date.now()
  let lastTick = performance.now()
  let duration = 0
  let active = 0
  let maxDepth = 0
  let scrollSeconds = 0
  let lastScroll = 0
  let lastScrollY = scrollY
  let direction = 'down'
  let speed = 0
  let scrollTimer: ReturnType<typeof setTimeout> | undefined
  let mutationTimer: ReturnType<typeof setTimeout> | undefined
  let flushTimer: ReturnType<typeof setInterval> | undefined
  let refreshTimer: ReturnType<typeof setInterval> | undefined
  let tickTimer: ReturnType<typeof setInterval> | undefined
  let milestones = new Set<number>()
  let refreshPending = false
  const abort = new AbortController()
  const cleanups: (() => void)[] = []
  const seenForms = new WeakSet<Element>()
  const startedForms = new WeakSet<Element>()
  const visibleSections = new Map<Element, number>()
  const sectionDurations = new Map<Element, number>()
  const observed = new WeakSet<Element>()
  const lastClicks: { key: string; at: number; x: number; y: number }[] = []
  let lcp = 0
  let cls = 0
  let clsWindow = 0
  let clsWindowStart = 0
  let clsLast = 0
  const interactions = new Map<number, number>()
  let loadReported = false

  const add = (type: EventType, data: AnalyticsEvent['data'] = {}) => {
    if (disposed || !consentAllowed()) return
    const filtered = Object.fromEntries(Object.entries(data).filter(([key, value]) => DATA_KEYS.has(key) && ((typeof value === 'string' && value.length <= 96) || (typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean')))
    queue.push({ id: crypto.randomUUID(), type, at: new Date().toISOString(), path, page_id: pageId, data: filtered })
    if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE)
    if (queue.length >= 40 && !flushing) void flush()
  }

  const flush = async (beacon = false) => {
    if (!sessionId || !queue.length || (flushing && !beacon) || !consentAllowed()) return
    const batch = queue.slice(0, 40)
    const body = JSON.stringify({ session_id: sessionId, events: batch })
    if (new Blob([body]).size > 48_000) { queue.splice(0, batch.length); return }
    if (beacon && navigator.sendBeacon) {
      if (navigator.sendBeacon('/api/analytics/events', new Blob([body], { type: 'application/json' }))) {
        queue.splice(0, batch.length)
        if (queue.length) void flush(true)
      }
      return
    }
    flushing = true
    try {
      const response = await fetch('/api/analytics/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, credentials: 'same-origin', keepalive: true })
      if (response.ok || response.status === 400) queue = queue.filter((entry) => !batch.some((sent) => sent.id === entry.id))
      if (response.status === 401 || response.status === 403 || response.status === 410) { ready = false; queue = [] }
    } catch { /* bounded retry on the next heartbeat, with the same event ids */ }
    finally { flushing = false }
  }

  const tick = () => {
    const now = performance.now()
    const elapsed = Math.min(5, Math.max(0, (now - lastTick) / 1000))
    lastTick = now
    duration += elapsed
    if (document.visibilityState === 'visible' && Date.now() - lastInteraction < IDLE_MS) {
      active += elapsed
      for (const element of visibleSections.keys()) sectionDurations.set(element, (sectionDurations.get(element) || 0) + elapsed)
    }
  }

  const sectionFlush = () => {
    for (const [element, seconds] of sectionDurations) {
      if (seconds > 0) add('section', { section: keyFor(element, 'section'), visible_seconds: Math.round(seconds * 10) / 10, depth: maxDepth })
    }
    sectionDurations.clear()
  }

  const measure = (type: 'heartbeat' | 'page_exit' | 'session_end' = 'heartbeat') => {
    tick()
    sectionFlush()
    add(type, { duration_seconds: Math.round(Math.min(duration, 300) * 10) / 10, active_seconds: Math.round(Math.min(active, duration, 300) * 10) / 10, depth: maxDepth, status: document.visibilityState !== 'visible' || Date.now() - lastInteraction >= IDLE_MS ? 'idle' : 'active' })
    duration = 0
    active = 0
    if (settings?.track_scroll && scrollSeconds > 0) {
      add('scroll', { depth: maxDepth, direction, speed: Math.round(speed), scroll_seconds: Math.round(scrollSeconds * 10) / 10 })
      scrollSeconds = 0
    }
  }

  const performanceFlush = () => {
    if (!settings?.track_performance) return
    const data: AnalyticsEvent['data'] = {}
    if (lcp) data.lcp = Math.round(lcp)
    if (PerformanceObserver.supportedEntryTypes?.includes('layout-shift')) data.cls = Math.round(cls * 10000) / 10000
    // Event Timing's high-percentile interaction duration is an estimate, not a web-vitals library implementation.
    const values = [...interactions.values()].sort((a, b) => b - a)
    if (values.length) data.inp = Math.round(values[Math.floor(values.length / 50)] || values[0])
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (!loadReported && navigation?.loadEventEnd && publicAnalyticsPath(new URL(navigation.name).pathname) === path) {
      data.load_ms = Math.round(navigation.loadEventEnd - navigation.startTime)
      loadReported = true
    }
    if (Object.keys(data).length) add('performance', data)
  }

  const storedSession = () => {
    try {
      const value = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null') as { id?: string; at?: number } | null
      return value?.id && UUID.test(value.id) && Date.now() - Number(value.at) < SESSION_MS ? value.id : undefined
    } catch { return undefined }
  }
  const saveSession = () => { try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: sessionId, at: lastInteraction })) } catch { /* storage blocked */ } }

  const bootstrap = async (rotate = false) => {
    if (disposed || !consentAllowed() || refreshPending) return
    refreshPending = true
    try {
      const token = await getToken()
      if (disposed || !consentAllowed()) return
      const { category, browser, os } = describeDevice()
      const response = await fetch('/api/analytics/session', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ path, device: { category, browser, os }, referrer: safeReferrer(), session_id: rotate ? undefined : storedSession() }), signal: abort.signal, credentials: 'same-origin' })
      if (!response.ok || response.status === 204) return
      const result = await response.json() as Bootstrap
      if (disposed || !consentAllowed() || !UUID.test(result.session_id) || !result.settings?.enabled) return
      sessionId = result.session_id
      settings = result.settings
      pageId = crypto.randomUUID()
      ready = true
      lastTick = performance.now()
      duration = 0
      active = 0
      maxDepth = 0
      milestones = new Set()
      saveSession()
      add('page_view', { viewport_width: innerWidth, viewport_height: innerHeight, document_height: document.documentElement.scrollHeight })
      if (flushTimer) clearInterval(flushTimer)
      flushTimer = setInterval(() => { if (ready && consentAllowed()) { measure(); performanceFlush(); void flush() } }, Math.min(120, Math.max(15, settings.heartbeat_seconds)) * 1000)
      observeElements()
      recordScroll()
      void flush()
    } catch { /* Analytics must never break the page or fall back to nonconsensual collection. */ }
    finally { refreshPending = false }
  }

  const activity = () => {
    if (document.visibilityState !== 'visible' || !consentAllowed()) return
    if (ready && Date.now() - lastInteraction >= SESSION_MS) {
      measure('session_end')
      void flush()
      ready = false
      queue = []
      void bootstrap(true)
    }
    lastInteraction = Date.now()
    if (sessionId) saveSession()
  }

  const recordScroll = () => {
    if (!ready || !settings?.track_scroll || document.visibilityState !== 'visible') return
    const height = Math.max(document.documentElement.scrollHeight, innerHeight)
    const depth = Math.min(100, Math.round(((scrollY + innerHeight) / height) * 100))
    maxDepth = Math.max(maxDepth, depth)
    for (const milestone of [25, 50, 75, 90, 100]) {
      if (depth >= milestone && !milestones.has(milestone)) { milestones.add(milestone); add('scroll', { depth: maxDepth, milestone, direction, speed: Math.round(speed) }) }
    }
  }
  const onScroll = () => {
    activity()
    const now = performance.now()
    if (lastScroll && now - lastScroll < 1000) scrollSeconds += Math.min(0.25, (now - lastScroll) / 1000)
    direction = scrollY >= lastScrollY ? 'down' : 'up'
    speed = lastScroll ? Math.min(100000, Math.abs(scrollY - lastScrollY) * 1000 / Math.max(16, now - lastScroll)) : 0
    lastScrollY = scrollY
    lastScroll = now
    if (!scrollTimer) scrollTimer = setTimeout(() => { scrollTimer = undefined; recordScroll() }, 250)
  }

  const sectionObserver = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((entries) => {
    tick()
    for (const entry of entries) {
      if (entry.target.tagName === 'FORM') {
        if (entry.isIntersecting && !seenForms.has(entry.target) && ready) { seenForms.add(entry.target); add('form_view', { form: keyFor(entry.target, 'form') }) }
      } else if (entry.isIntersecting) {
        if (!visibleSections.has(entry.target) && ready) add('section', { section: keyFor(entry.target, 'section'), visible_seconds: 0, depth: maxDepth })
        visibleSections.set(entry.target, performance.now())
      } else visibleSections.delete(entry.target)
    }
  }, { threshold: 0.05 }) : null
  const observeElements = () => {
    if (!ready) return
    for (const element of document.querySelectorAll('section,form')) {
      if (!isPrivate(element) && !observed.has(element)) { observed.add(element); sectionObserver?.observe(element) }
    }
  }
  const mutationObserver = new MutationObserver(() => {
    if (!mutationTimer) mutationTimer = setTimeout(() => { mutationTimer = undefined; observeElements() }, 500)
  })
  mutationObserver.observe(document.body, { childList: true, subtree: true })

  const onClick = (event: MouseEvent) => {
    activity()
    if (!ready || !settings?.track_clicks || !(event.target instanceof Element) || isPrivate(event.target) || event.target.closest('input,textarea,select')) return
    const target = event.target.closest('a,button,[role="button"],img,[data-analytics-id],article') || event.target
    const element = keyFor(target, 'a,button,[role="button"],img,[data-analytics-id],article')
    const box = target.getBoundingClientRect()
    let kind = target.closest('nav') ? 'menu' : target.tagName === 'BUTTON' || target.getAttribute('role') === 'button' ? 'button' : target.tagName === 'A' ? 'link' : target.tagName === 'IMG' ? 'image' : target.tagName === 'ARTICLE' ? 'card' : 'dead'
    const link = target.closest('a')
    if (link) {
      try {
        const url = new URL(link.href, location.origin)
        const name = url.protocol === 'tel:' ? 'phone_click' : url.protocol === 'mailto:' ? 'email_click' : /(^|\.)(wa\.me|whatsapp\.com)$/.test(url.hostname) ? 'whatsapp_click' : null
        if (name && settings.conversions.includes(name)) add('conversion', { name })
        if (/^(www\.)?(instagram\.com|facebook\.com|linkedin\.com|youtube\.com|x\.com)$/.test(url.hostname)) kind = 'social'
      } catch { /* no URL details are stored */ }
    }
    const at = performance.now()
    while (lastClicks.length && at - lastClicks[0].at > 2000) lastClicks.shift()
    const repeated = lastClicks.filter((click) => click.key === element)
    if (repeated.length >= 2 && repeated.every((click) => Math.abs(click.x - event.clientX) < 30 && Math.abs(click.y - event.clientY) < 30)) kind = 'rage'
    else if (repeated.length) kind = 'repeated'
    lastClicks.push({ key: element, at, x: event.clientX, y: event.clientY })
    if (lastClicks.length > 12) lastClicks.shift()
    add('click', { element, tag: target.tagName.toLowerCase(), kind, x: Math.min(1, Math.max(0, (event.clientX + scrollX) / Math.max(document.documentElement.scrollWidth, 1))), y: Math.min(1, Math.max(0, (event.clientY + scrollY) / Math.max(document.documentElement.scrollHeight, 1))), element_x: Math.min(1, Math.max(0, (event.clientX - box.left) / Math.max(box.width, 1))), element_y: Math.min(1, Math.max(0, (event.clientY - box.top) / Math.max(box.height, 1))), viewport_width: innerWidth, viewport_height: innerHeight, document_height: document.documentElement.scrollHeight })
  }

  const onForm = (event: Event) => {
    if (!(event.target instanceof Element) || isPrivate(event.target)) return
    const form = event.target.closest('form')
    if (!form) return
    const key = keyFor(form, 'form')
    if (event.type === 'focusin' || event.type === 'change') {
      activity()
      if (!startedForms.has(form)) { startedForms.add(form); add('form_start', { form: key }) }
    } else if (event.type === 'submit') add('form_attempt', { form: key })
    else if (event.type === 'invalid') {
      const field = event.target as HTMLInputElement
      const category = field.validity.valueMissing ? 'required' : field.validity.typeMismatch ? 'type' : field.validity.patternMismatch ? 'pattern' : field.validity.tooLong || field.validity.tooShort ? 'length' : 'validation'
      add('form_error', { form: key, category, field: `field-${Array.from(form.elements).indexOf(field)}` })
    }
  }
  const onVisibility = () => {
    measure()
    performanceFlush()
    if (document.visibilityState !== 'visible') void flush(true)
    else { lastTick = performance.now(); void flush() }
  }
  const onPageHide = () => { measure('page_exit'); performanceFlush(); void flush(true) }
  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<{ type: EventType; data: AnalyticsEvent['data'] }>).detail
    if (detail && ['form_success', 'form_error', 'conversion'].includes(detail.type)) {
      add(detail.type, detail.data)
      queueMicrotask(() => { void flush() })
    }
  }
  const listen = (target: EventTarget, type: string, callback: EventListener, options: AddEventListenerOptions = {}) => {
    target.addEventListener(type, callback, options)
    cleanups.push(() => target.removeEventListener(type, callback, options))
  }
  listen(window, 'scroll', onScroll, { passive: true })
  listen(document, 'click', onClick as EventListener, { passive: true })
  listen(document, 'pointerdown', activity, { passive: true })
  // Key contents are never inspected or recorded; this only resets the inactivity clock.
  listen(document, 'keydown', activity, { passive: true })
  for (const type of ['focusin', 'change', 'submit', 'invalid']) listen(document, type, onForm, { capture: true })
  listen(document, 'visibilitychange', onVisibility)
  listen(window, 'pagehide', onPageHide)
  listen(window, ANALYTICS_EVENT, onCustom)
  listen(window, 'error', (event) => { if (settings?.track_performance) add('error', { category: event.target === window ? 'runtime' : 'resource' }) }, { capture: true })
  listen(window, 'unhandledrejection', () => { if (settings?.track_performance) add('error', { category: 'unhandled_rejection' }) })

  if (typeof PerformanceObserver !== 'undefined') {
    for (const type of ['largest-contentful-paint', 'layout-shift', 'event']) {
      if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue
      try {
        const observer = new PerformanceObserver((list) => {
          for (const raw of list.getEntries()) {
            const entry = raw as TimingEntry
            if (type === 'largest-contentful-paint') lcp = entry.startTime
            if (type === 'layout-shift' && !entry.hadRecentInput) {
              if (entry.startTime - clsLast > 1000 || entry.startTime - clsWindowStart > 5000) { clsWindowStart = entry.startTime; clsWindow = 0 }
              clsWindow += entry.value || 0
              cls = Math.max(cls, clsWindow)
              clsLast = entry.startTime
            }
            if (type === 'event' && entry.interactionId) {
              interactions.set(entry.interactionId, Math.max(interactions.get(entry.interactionId) || 0, entry.duration))
              if (interactions.size > 500) interactions.delete(interactions.keys().next().value!)
            }
          }
        })
        observer.observe({ type, buffered: true, ...(type === 'event' ? { durationThreshold: 40 } : {}) })
        cleanups.push(() => observer.disconnect())
      } catch { /* unsupported metric stays unavailable */ }
    }
  }
  tickTimer = setInterval(() => { if (ready) tick() }, 1000)
  refreshTimer = setInterval(async () => {
    if (!ready || !consentAllowed() || document.visibilityState !== 'visible') return
    try {
      const response = await fetch('/api/analytics/session', { credentials: 'same-origin', signal: abort.signal })
      if (!response.ok) return
      const result = await response.json() as { settings: AnalyticsSettings }
      settings = result.settings
      if (!settings.enabled) { ready = false; queue = [] }
    } catch { /* use last validated settings */ }
  }, 5 * 60_000)
  void bootstrap()

  return () => {
    if (disposed) return
    if (ready && consentAllowed()) { measure('page_exit'); performanceFlush(); void flush(true) }
    disposed = true
    abort.abort()
    cleanups.forEach((cleanup) => cleanup())
    sectionObserver?.disconnect()
    mutationObserver.disconnect()
    if (tickTimer) clearInterval(tickTimer)
    if (flushTimer) clearInterval(flushTimer)
    if (refreshTimer) clearInterval(refreshTimer)
    if (scrollTimer) clearTimeout(scrollTimer)
    if (mutationTimer) clearTimeout(mutationTimer)
    visibleSections.clear()
    sectionDurations.clear()
  }
}
