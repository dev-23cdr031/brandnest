'use client'

import { useEffect, useState } from 'react'
import { Crown, Loader2, Medal } from 'lucide-react'
import { TeamMemberAvatar } from '@/components/TeamMemberAvatar'
import { recoveredSeason1Standings, type Season1Standing } from '@/lib/season1-total-points'
import { supabase } from '@/lib/supabase'

type TotalPointsTableProps = {
  editable?: boolean
}

type Row = Season1Standing & {
  isTeam1: boolean
}

/**
 * Self-contained cumulative total points table for both teams in a single view.
 * Admin (editable) sees +/- controls and a save button; other dashboards get a
 * read-only view.
 */
export function TotalPointsTable({ editable = false }: TotalPointsTableProps) {
  const [rows, setRows] = useState<Season1Standing[]>(recoveredSeason1Standings)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const load = async () => {
      const { data, error: loadError } = await supabase
        .from('season1_total_points')
        .select('id,name,team_name,points')

      if (!active) return
      if (loadError || !data || data.length === 0) {
        setRows(recoveredSeason1Standings)
        setError('Saved Season 1 standings are unavailable. Showing the recovered snapshot; missing scores are marked —.')
      } else {
        setRows(data.map((row: { id: string; name: string; team_name: 'Team 1' | 'Team 2'; points: number | null }) => ({
          id: row.id,
          name: row.name,
          teamName: row.team_name,
          points: row.points,
        })))
      }
      setLoading(false)
    }

    void load()
    return () => {
      active = false
    }
  }, [])

  const rankedRows: Row[] = [...rows]
    .sort((a, b) => {
      if (a.points === null) return b.points === null ? a.name.localeCompare(b.name) : 1
      if (b.points === null) return -1
      return b.points - a.points
    })
    .map((row) => ({ ...row, isTeam1: row.teamName === 'Team 1' }))

  let nextRank = 0
  const rowsWithRanks = rankedRows.map((row) => ({
    row,
    rank: row.points === null ? null : ++nextRank,
  }))

  const team1Total = rows.filter((r) => r.teamName === 'Team 1').reduce((sum, r) => sum + (r.points ?? 0), 0)
  const team2Total = rows.filter((r) => r.teamName === 'Team 2').reduce((sum, r) => sum + (r.points ?? 0), 0)
  const totalPoints = team1Total + team2Total

  const updatePoints = (memberId: string, delta: number) => {
    setRows((current) =>
      current.map((member) =>
        member.id === memberId
          ? { ...member, points: Math.max(0, (member.points ?? 0) + delta) }
          : member,
      ),
    )
  }

  const save = async () => {
    setSaving(true)
    setMessage('')
    setError('')
    const { error: saveError } = await supabase.from('season1_total_points').upsert(
      rows.map(({ id, name, teamName, points }) => ({
        id,
        name,
        team_name: teamName,
        points,
      })),
      { onConflict: 'id' },
    )
    setSaving(false)
    if (saveError) setError(`Failed to save points: ${saveError.message}`)
    else setMessage('Season 1 points saved!')
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Medal className="h-5 w-5 text-amber-400" />
          <h2 className="text-xl font-black text-white">Season 1 Total Points</h2>
        </div>
        {editable && (
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-600 to-amber-500 px-6 py-2.5 text-sm font-bold text-white shadow-[0_20px_60px_rgba(245,158,11,0.3)] transition hover:from-amber-500 hover:to-amber-400 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Medal className="h-4 w-4" />}
            {saving ? 'Saving...' : 'Save Points'}
          </button>
        )}
      </div>

      {message && (
        <p className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{message}</p>
      )}
      {error && (
        <p className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>
      )}
      {!loading && (
        <p className="text-sm text-white/50">Scores marked — could not be recovered and are excluded from the totals.</p>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] py-20 text-white/60">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-red-400" />
          Loading teams...
        </div>
      ) : rowsWithRanks.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] py-20 text-center">
          <Medal className="mx-auto h-10 w-10 text-white/30" />
          <p className="mt-4 text-lg font-semibold text-white/70">No team data yet</p>
          <p className="mt-1 text-sm text-white/45">Season 1 total points will appear here once teams are added.</p>
        </div>
      ) : (
        <>
          {/* Summary */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-red-300/80">Team 1</p>
              <p className="mt-1 text-2xl font-black text-red-400">{team1Total}</p>
            </div>
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-300/80">Season 1 Total Points</p>
              <p className="mt-1 text-2xl font-black text-amber-300">{totalPoints}</p>
            </div>
            <div className="rounded-2xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-300/80">Team 2</p>
              <p className="mt-1 text-2xl font-black text-blue-400">{team2Total}</p>
            </div>
          </div>

          {/* Single combined table for both teams */}
          <div className="overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="border-b border-white/10 bg-black/30 text-xs uppercase tracking-wider text-white/50">
                  <tr>
                    <th className="px-4 py-3 font-semibold">#</th>
                    <th className="px-4 py-3 font-semibold">Member</th>
                    <th className="px-4 py-3 font-semibold">Team</th>
                    <th className="px-4 py-3 text-right font-semibold">Points</th>
                    {editable && <th className="px-4 py-3 text-right font-semibold">Adjust</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {rowsWithRanks.map(({ row, rank }) => {
                        const isTop = rank === 1 && row.points !== null && row.points > 0
                    const accentText = row.isTeam1 ? 'text-red-400' : 'text-blue-400'
                    const accentBg = row.isTeam1 ? 'bg-red-500/10' : 'bg-blue-500/10'
                    const accentBorder = row.isTeam1 ? 'border-red-500/30' : 'border-blue-500/30'
                    return (
                      <tr
                            key={row.id}
                        className={isTop ? 'bg-amber-500/[0.06]' : 'transition hover:bg-white/[0.03]'}
                      >
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-black ${
                              isTop ? 'bg-amber-500/20 text-amber-300' : 'bg-white/10 text-white/60'
                            }`}
                          >
                            {rank ?? '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <TeamMemberAvatar name={row.name} />
                            <div>
                              <p className={`font-semibold ${isTop ? 'text-amber-300' : 'text-white'}`}>
                                {row.name}
                                {isTop && <Crown className="ml-1.5 inline h-4 w-4" />}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full border ${accentBorder} ${accentBg} ${accentText} px-2.5 py-0.5 text-xs font-bold`}
                          >
                            {row.teamName}
                          </span>
                        </td>
                        <td className={`px-4 py-3 text-right text-lg font-black ${accentText}`}>{row.points ?? '—'}</td>
                        {editable && (
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => updatePoints(row.id, -1)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-white/70 transition hover:bg-white/10"
                                aria-label={`Decrease ${row.name} points`}
                              >
                                −
                              </button>
                              <button
                                type="button"
                                onClick={() => updatePoints(row.id, 1)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-white/20"
                                aria-label={`Increase ${row.name} points`}
                              >
                                +
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

