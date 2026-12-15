'use client'

import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { cancelAdminRecord, fetchAdminReport, type AdminMeeting, type AdminReport } from './admin-report'

type Props = {
  request: <T>(url: string, options?: RequestInit) => Promise<T>
  onChanged: () => void
}

const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm font-medium text-white/75 transition hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 disabled:cursor-not-allowed disabled:opacity-50'

export function AdminMeetings({ request, onChanged }: Props) {
  const [report, setReport] = useState<AdminReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [workingId, setWorkingId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [shownCount, setShownCount] = useState(25)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setReport(await fetchAdminReport(request))
    } catch (err) {
      setReport(null)
      setError(`Admin meeting report unavailable. ${err instanceof Error ? err.message : 'Please try again.'}`)
    } finally { setLoading(false) }
  }, [request])

  useEffect(() => { void Promise.resolve().then(load) }, [load])

  async function cancel(meeting: AdminMeeting) {
    if (workingId || !window.confirm(`Cancel the scheduled record “${meeting.title}”? This will not end a call already in progress.`)) return
    setWorkingId(meeting.id)
    setError('')
    setNotice('')
    try {
      await cancelAdminRecord(request, meeting.id)
      setReport(null)
      setNotice('The meeting record was cancelled. Calls already in progress are not ended.')
      onChanged()
      await load()
    } catch (err) {
      setReport(null)
      setError(`${err instanceof Error ? err.message : 'Could not confirm cancellation.'} Refresh the report to check the current status.`)
    } finally { setWorkingId('') }
  }

  const sorted = report ? [...report.items].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)) : []

  return (
    <section aria-labelledby="admin-meetings-heading" className="mt-12 border-t border-white/10 pt-10">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-red-400"><ShieldCheck size={16} /> Admin overview</p>
          <h2 id="admin-meetings-heading" className="mt-3 text-2xl font-semibold tracking-tight text-[#f5f2ef]">Meeting records</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-white/60">All hosts · scheduled and cancelled records. Cancelling a record does not end a call already in progress.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading || !!workingId} className={buttonClass}><RefreshCw size={15} /> Refresh report</button>
      </div>
      {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">{notice}</p>}
      {error && <p role="alert" className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>}
      {loading ? <p role="status" className="mt-6 text-sm text-white/60">Loading meeting records…</p> : report && <>
        <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {([['Total records', report.summary.total], ['Scheduled', report.summary.scheduled], ['Cancelled', report.summary.cancelled]] as const).map(([label, count]) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-[#151516] px-5 py-4">
              <dt className="text-xs font-semibold uppercase tracking-[0.15em] text-white/50">{label}</dt>
              <dd className="mt-2 text-3xl font-semibold tabular-nums">{count}</dd>
            </div>
          ))}
        </dl>
        {sorted.length === 0 ? <div className="mt-4 rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/60">No meeting records yet.</div> : <>
          <p className="mt-6 text-xs text-white/50">Showing {Math.min(shownCount, sorted.length)} of {sorted.length} records</p>
          <ul className="mt-3 space-y-3">
            {sorted.slice(0, shownCount).map(meeting => <li key={meeting.id} className="rounded-2xl border border-white/10 bg-[#151516] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className={`text-xs font-bold uppercase tracking-[0.17em] ${meeting.status === 'scheduled' ? 'text-red-400' : 'text-white/50'}`}>{meeting.status}</p>
                  <h3 className="mt-2 break-words text-lg font-semibold text-[#f5f2ef]">{meeting.title}</h3>
                  <p className="mt-3 flex items-center gap-2 text-sm text-white/65"><CalendarDays size={15} />{new Date(meeting.startsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} · {meeting.durationMinutes} min</p>
                  <p className="mt-2 break-all text-xs text-white/50">Host ID: {meeting.hostId}</p>
                </div>
                {meeting.status === 'scheduled' && <button type="button" disabled={!!workingId} onClick={() => void cancel(meeting)} className={buttonClass}><X size={15} />{workingId === meeting.id ? 'Cancelling…' : 'Cancel record'}</button>}
              </div>
            </li>)}
          </ul>
          {shownCount < sorted.length && <button type="button" onClick={() => setShownCount(count => count + 25)} className={`${buttonClass} mt-4`}>Show more records</button>}
        </>}
      </>}
    </section>
  )
}
