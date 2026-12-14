export const ANALYTICS_VIEWS = ['overview', 'live', 'visitors', 'journey', 'pages', 'devices', 'scroll', 'heatmaps', 'sources', 'conversions', 'forms', 'performance', 'insights', 'settings'] as const
export type AnalyticsView = typeof ANALYTICS_VIEWS[number]
export const EVENT_TYPES = ['page_view', 'page_exit', 'heartbeat', 'click', 'scroll', 'section', 'form_view', 'form_start', 'form_attempt', 'form_success', 'form_error', 'conversion', 'performance', 'error', 'session_end'] as const
export type EventType = typeof EVENT_TYPES[number]
export type AnalyticsEvent = { id: string; type: EventType; at: string; path: string; page_id: string; data: Record<string, string | number | boolean> }
export type DeviceInfo = { category: 'desktop' | 'mobile' | 'tablet'; browser: string; browser_version: string; os: string; os_version: string; brand: string; model: string; screen: string; viewport: string; orientation: string; language: string; timezone: string; touch: boolean; network: string }
export type AnalyticsSettings = { enabled: boolean; sample_rate: number; heartbeat_seconds: number; retention_days: number; track_clicks: boolean; track_scroll: boolean; track_performance: boolean; conversions: string[] }
export const DEFAULT_SETTINGS: AnalyticsSettings = { enabled: true, sample_rate: 1, heartbeat_seconds: 30, retention_days: 90, track_clicks: true, track_scroll: true, track_performance: true, conversions: ['contact_submitted', 'application_submitted', 'signup_success', 'login_success', 'whatsapp_click', 'phone_click', 'email_click'] }
export type AnalyticsRow = Record<string, string | number | boolean | null>
export type SessionRow = { id: string; visitor_id: string; started_at: string; last_active_at: string; ended_at: string | null; entry_page: string; current_page: string; duration_seconds: number; active_seconds: number; page_count: number; source: string; device: DeviceInfo; authenticated: boolean; returning: boolean; converted: boolean; score: number; status: string }
export type AnalyticsReport = {
  summary: Record<string, number>; series: AnalyticsRow[]; pages: AnalyticsRow[]; devices: AnalyticsRow[]; sources: AnalyticsRow[]; scroll: AnalyticsRow[]; clicks: AnalyticsRow[]; forms: AnalyticsRow[]; performance: AnalyticsRow[]; conversions: AnalyticsRow[]; funnel: AnalyticsRow[]; sessions: SessionRow[]; total_sessions: number; usage: Record<string, number>; generated_at: string
}
export type AnalyticsTimeline = { session: SessionRow; visitor: { id: string; first_seen: string; last_seen: string }; sessions: SessionRow[]; events: AnalyticsEvent[]; total: number }
