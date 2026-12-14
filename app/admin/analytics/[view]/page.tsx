import { notFound } from 'next/navigation'
import { ANALYTICS_VIEWS, type AnalyticsView } from '@/lib/analytics/types'
import { AnalyticsDashboard } from '@/components/analytics/AnalyticsDashboard'

export const metadata = { title: 'Visitor Analytics | Brandnest Admin', robots: { index: false, follow: false } }

export default async function AnalyticsPage({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params
  if (!ANALYTICS_VIEWS.includes(view as AnalyticsView)) notFound()
  return <AnalyticsDashboard view={view as AnalyticsView} />
}
