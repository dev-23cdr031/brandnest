'use client'

import type { EventType } from './types'

export const ANALYTICS_EVENT = 'brandnest:analytics-event'
export const CONSENT_KEY = 'brandnest.analytics.consent.v1'
export const SESSION_KEY = 'brandnest.analytics.session.v1'
export type ConsentChoice = 'accepted' | 'rejected'
let enabled = false

export function setAnalyticsEnabled(value: boolean) {
  enabled = value
}

export function analyticsEnabled(): boolean {
  if (!enabled || typeof window === 'undefined' || privacySignalEnabled()) return false
  try { return localStorage.getItem(CONSENT_KEY) === 'accepted' } catch { return false }
}

export function privacySignalEnabled(): boolean {
  if (typeof navigator === 'undefined') return false
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string }
  const signal = nav.doNotTrack || nav.msDoNotTrack || (typeof window !== 'undefined' ? (window as Window & { doNotTrack?: string }).doNotTrack : undefined)
  return signal === '1' || signal === 'yes' || nav.globalPrivacyControl === true
}

/** Only static, non-sensitive metadata belongs here. The server independently validates it. */
export function trackAnalyticsEvent(type: EventType, data: Record<string, string | number | boolean> = {}) {
  if (!analyticsEnabled()) return
  window.dispatchEvent(new CustomEvent(ANALYTICS_EVENT, { detail: { type, data } }))
}

export function trackFormResult(form: string, success: boolean, category = 'server') {
  trackAnalyticsEvent(success ? 'form_success' : 'form_error', { form, ...(success ? {} : { category }) })
}

export function trackConversion(name: string) {
  trackAnalyticsEvent('conversion', { name })
}
