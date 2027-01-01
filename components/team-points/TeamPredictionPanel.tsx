'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Sparkles,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { getCompetitionDateKey, getCurrentWeekKey, getWeeklyPoints } from '@/lib/weekly-points'
import {
  getPredictionAccuracy,
  hasPredictionChanged,
  predictWeeklyWinner,
  type CompletedTeamWeek,
  type PredictionTeam,
  type TeamPrediction,
  type TeamPredictionSnapshot,
} from '@/lib/team-prediction'
import {
  loadTeamPrediction,
  reconcileTeamPrediction,
} from '@/lib/team-prediction-client'

type PredictionResponse = {
  prediction: TeamPrediction
  predictionChanged: boolean
  lastUpdatedAt: string | null
  isPersisted: boolean
  history: CompletedTeamWeek[]
  accuracy: ReturnType<typeof getPredictionAccuracy>
  snapshots: TeamPredictionSnapshot[]
}

type TeamPredictionPanelProps = {
  teams: PredictionTeam[]
  isAdmin: boolean
}

function formatUpdatedAt(value: string | null) {
  if (!value) return 'No saved prediction yet'
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value)) + ' IST'
}

function formatWeek(weekKey: string) {
  const [year, month, day] = weekKey.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

function teamName(id: string | null, teams: TeamPrediction['teamScores']) {
  if (!id) return 'No clear favorite'
  return teams.find((team) => team.teamId === id)?.teamName ?? id
}

function resultText(id: string | null, scores: CompletedTeamWeek['scores']) {
  if (!id) return 'Tie'
  return scores.find((score) => score.teamId === id)?.teamName ?? id
}

function currentInputSnapshot(teams: PredictionTeam[]) {
  const weekKey = getCurrentWeekKey()
  return [...teams]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((team) => {
      const points = getWeeklyPoints(team, weekKey)
      return {
        id: team.id,
        name: team.name,
        members: [...team.members]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((member) => ({
            id: member.id,
            name: member.name,
            points: points[member.id] ?? 0,
          })),
      }
    })
}

export default function TeamPredictionPanel({ teams, isAdmin }: TeamPredictionPanelProps) {
  const [data, setData] = useState<PredictionResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    const next = await loadTeamPrediction() as PredictionResponse
    setData(next)
    setError('')
  }, [])

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      let reconciliationError = ''
      if (isAdmin) {
        try {
          const result = await reconcileTeamPrediction() as PredictionResponse
          if (active) {
            setData(result)
            setError('')
            setLoading(false)
          }
          return
        } catch (reason) {
          reconciliationError = reason instanceof Error ? reason.message : 'Could not archive the previous competition week.'
        }
      }

      try {
        const result = await loadTeamPrediction() as PredictionResponse
        if (active) {
          setData(result)
          setError(reconciliationError)
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : 'Could not load team prediction data.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()
    const handleRefresh = () => {
      void refresh().catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not refresh team prediction data.')
      })
    }
    window.addEventListener('team-prediction-refresh', handleRefresh)
    const channel = supabase
      .channel('team-prediction-panel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, handleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_prediction_snapshots' }, handleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_week_results' }, handleRefresh)
      .subscribe()
    let lastDate = getCompetitionDateKey()
    const rolloverInterval = setInterval(() => {
      const currentDate = getCompetitionDateKey()
      if (currentDate === lastDate) return
      lastDate = currentDate
      if (isAdmin) {
        void reconcileTeamPrediction()
          .then((result) => {
            if (active) {
              setData(result as PredictionResponse)
              setError('')
            }
          })
          .catch((reason: unknown) => {
            if (active) setError(reason instanceof Error ? reason.message : 'Could not archive the previous competition week.')
          })
      } else {
        handleRefresh()
      }
    }, 60_000)

    return () => {
      active = false
      clearInterval(rolloverInterval)
      window.removeEventListener('team-prediction-refresh', handleRefresh)
      void supabase.removeChannel(channel)
    }
  }, [isAdmin, refresh])

  const prediction = useMemo(() => {
    if (teams.length !== 2) return data?.prediction ?? null
    return predictWeeklyWinner(teams, data?.history ?? [], data?.snapshots ?? []) ?? data?.prediction ?? null
  }, [teams, data])

  const latestSnapshot = data?.snapshots[data.snapshots.length - 1] ?? null
  const hasUnsavedInputs = useMemo(() => {
    if (!latestSnapshot) return isAdmin && !!data
    return JSON.stringify(currentInputSnapshot(teams)) !== JSON.stringify(
      [...latestSnapshot.teamScores]
        .sort((a, b) => a.teamId.localeCompare(b.teamId))
        .map((score) => ({
        id: score.teamId,
        name: score.teamName,
        members: Object.entries(score.memberPoints)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([id, points]) => ({
            id,
            name: teams.flatMap((team) => team.members).find((member) => member.id === id)?.name ?? id,
            points,
          })),
        })),
    )
  }, [teams, latestSnapshot, isAdmin, data])
  const predictionChanged = Boolean(
    latestSnapshot &&
    prediction &&
    hasPredictionChanged(latestSnapshot.prediction, prediction),
  )

  if (loading && !data) {
    return (
      <section className="mt-6 animate-pulse rounded-3xl border border-amber-400/20 bg-[#111217] p-6 text-white/70" aria-busy="true">
        Loading AI winner prediction…
      </section>
    )
  }

  if (!prediction) {
    return (
      <section className="mt-6 rounded-3xl border border-white/10 bg-[#111217] p-6 text-white">
        <h3 className="flex items-center gap-2 text-lg font-black">
          <Sparkles className="h-5 w-5 text-amber-300" />
          AI Winner Prediction
        </h3>
        <p className="mt-2 text-sm text-white/85">Prediction is unavailable until both competition teams are loaded.</p>
        {error && <p className="mt-3 text-sm text-red-200" role="alert">{error}</p>}
      </section>
    )
  }

  const currentLeader = prediction.currentLeaderTeamId
    ? teamName(prediction.currentLeaderTeamId, prediction.teamScores)
    : 'Tied'
  const currentLeaderColor = prediction.currentLeaderTeamId === prediction.teamScores[0]?.teamId
    ? 'text-red-200'
    : prediction.currentLeaderTeamId === prediction.teamScores[1]?.teamId
      ? 'text-blue-200'
      : 'text-white'
  const predictedWinner = teamName(prediction.predictedWinnerTeamId, prediction.teamScores)
  const percentDifference = Math.abs(
    (prediction.teamScores[0]?.probability ?? 50) - (prediction.teamScores[1]?.probability ?? 50),
  )
  const accuracy = data?.accuracy ?? { total: 0, correct: 0, incorrect: 0, accuracy: null, teamWise: {} }
  const totalPoints = prediction.teamScores.reduce((sum, team) => sum + team.currentPoints, 0)
  const firstPercent = totalPoints > 0
    ? (prediction.teamScores[0]?.currentPoints ?? 0) / totalPoints * 100
    : 50

  return (
    <section className="mt-6 overflow-hidden rounded-3xl border border-amber-400/20 bg-[radial-gradient(circle_at_100%_0%,rgba(245,158,11,0.10),transparent_35%),linear-gradient(145deg,#14151b,#0d0e12)] text-white shadow-[0_24px_80px_rgba(0,0,0,0.25)]">
      <div className="border-b border-white/10 px-5 py-5 sm:px-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.24em] text-amber-300">
              <Sparkles className="h-4 w-4" />
              Data-driven forecast
            </p>
            <h3 className="mt-2 text-xl font-black sm:text-2xl">AI Winner Prediction</h3>
            <p className="mt-1 text-sm text-white/85">Current Monday–Sunday week · {prediction.remainingDays} scoring day{prediction.remainingDays === 1 ? '' : 's'} remaining</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-300/10 px-3 py-1.5 text-xs font-bold text-amber-200">
              <Target className="h-3.5 w-3.5" />
              {prediction.confidence} confidence
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-white/85">
              <Clock3 className="h-3.5 w-3.5" />
              {hasUnsavedInputs
                ? 'Live preview · not saved'
                : predictionChanged && data?.lastUpdatedAt
                  ? `Live forecast · saved ${formatUpdatedAt(data.lastUpdatedAt)}`
                : data?.isPersisted
                  ? `Updated ${formatUpdatedAt(data.lastUpdatedAt)}`
                  : `Calculated ${formatUpdatedAt(prediction.generatedAt)}`}
            </span>
          </div>
        </div>
        {error && <p className="mt-4 rounded-xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">{error}</p>}
      </div>

      <div className="grid gap-4 p-5 sm:p-7 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {prediction.teamScores.map((team, index) => {
              const teamOne = index === 0
              const border = teamOne ? 'border-red-400/25' : 'border-blue-400/25'
              const text = teamOne ? 'text-red-200' : 'text-blue-200'
              const bar = teamOne ? 'from-red-600 to-red-400' : 'from-blue-600 to-sky-400'
              return (
                <article key={team.teamId} className={`rounded-2xl border ${border} bg-black/20 p-4`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className={`font-black ${text}`}>{team.teamName}</p>
                    <span className="text-xl font-black tabular-nums">{team.probability}%</span>
                  </div>
                  <div
                    className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/10"
                    role="progressbar"
                    aria-label={`${team.teamName} win probability`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={team.probability}
                  >
                    <div className={`h-full rounded-full bg-gradient-to-r ${bar} transition-[width] duration-700 ease-out`} style={{ width: `${team.probability}%` }} />
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-white/90">Current points</p>
                      <p className="mt-0.5 text-lg font-extrabold tabular-nums text-white">{team.currentPoints}</p>
                    </div>
                    <div>
                      <p className="text-xs text-white/90">Final score forecast</p>
                      <p className="mt-0.5 text-lg font-extrabold tabular-nums text-white">{team.projectedFinalPoints}</p>
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-white/75">{team.memberCount} active roster members</p>
                </article>
              )
            })}
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/75">Most likely outcome</p>
                <p className="mt-1 text-lg font-black text-amber-200">{predictedWinner}</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/75">Current leader</p>
                <p className={`mt-1 font-bold ${currentLeaderColor}`}>{currentLeader}</p>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between text-xs text-white/75">
              <span>Current score share</span>
              <span>{prediction.teamScores[0]?.teamName} {Math.round(firstPercent)}% · {prediction.teamScores[1]?.teamName} {Math.round(100 - firstPercent)}%</span>
            </div>
            <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-white/10">
              <div className="bg-gradient-to-r from-red-600 to-red-400 transition-[width] duration-700" style={{ width: `${firstPercent}%` }} />
              <div className="bg-gradient-to-r from-blue-400 to-blue-600 transition-[width] duration-700" style={{ width: `${100 - firstPercent}%` }} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/75">
              <span className="inline-flex items-center gap-1.5"><TrendingUp className="h-3.5 w-3.5 text-amber-300" /> Forecast margin: {Math.abs(prediction.pointsDifferenceForecast)} pts</span>
              {predictionChanged && <span className="font-bold text-amber-200">Prediction changed since the last saved snapshot</span>}
              {!predictionChanged && percentDifference <= 10 && <span className="text-white/75">The forecast is close</span>}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-black/15 p-4 sm:p-5">
          <h4 className="flex items-center gap-2 font-black">
            <Activity className="h-4 w-4 text-amber-300" />
            Why this forecast?
          </h4>
          <ul className="mt-3 space-y-3">
            {prediction.reasons.map((reason) => (
              <li key={reason} className="flex gap-2.5 text-sm leading-6 text-white/90">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                {reason}
              </li>
            ))}
          </ul>
          <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs leading-5 text-white/75">
            Weighted statistical estimate from current scores and observed records. Historical weeks: {prediction.historicalWeeks}; saved snapshots this week: {prediction.currentWeekSnapshots} across {prediction.currentWeekObservationDays} observation days. Probabilities are not guarantees.
          </div>
        </div>
      </div>

      <div className="border-t border-white/10 px-5 py-5 sm:px-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">Prediction accuracy</p>
            <h4 className="mt-1 text-lg font-black">Completed-week results only</h4>
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <span><b className="text-white">{accuracy.total}</b> predictions</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-300"><CheckCircle2 className="h-4 w-4" /> {accuracy.correct} correct</span>
            <span className="inline-flex items-center gap-1.5 text-red-200"><XCircle className="h-4 w-4" /> {accuracy.incorrect} incorrect</span>
            <span className="font-black text-amber-200">{accuracy.accuracy === null ? '—' : `${accuracy.accuracy}%`}</span>
          </div>
        </div>
        {accuracy.total === 0 && (
          <p className="mt-3 flex items-start gap-2 text-sm text-white/80">
            <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            Accuracy will be reported after a real completed week has both a saved forecast and final team scores.
          </p>
        )}
        {accuracy.total > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {Object.entries(accuracy.teamWise).map(([id, record]) => (
              <span key={id} className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-white/85">
                {prediction.teamScores.find((team) => team.teamId === id)?.teamName ?? id}: {record.actualWins}/{record.completedWeeks} actual wins · {record.correct}/{record.predictions} predicted correctly
              </span>
            ))}
          </div>
        )}

        <div className="mt-5 overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-white/[0.06] text-xs uppercase tracking-wider text-white/75">
              <tr>
                <th className="px-4 py-3 font-bold">Week</th>
                <th className="px-4 py-3 font-bold">Predicted</th>
                <th className="px-4 py-3 font-bold">Actual</th>
                <th className="px-4 py-3 font-bold">Predicted odds</th>
                <th className="px-4 py-3 font-bold">Final points</th>
                <th className="px-4 py-3 font-bold">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {(data?.history ?? []).map((week) => {
                const predictedName = !week.prediction
                  ? 'No saved forecast'
                  : week.predictedWinnerTeamId
                    ? resultText(week.predictedWinnerTeamId, week.scores)
                    : 'No clear favorite'
                const actualName = resultText(week.actualWinnerTeamId, week.scores)
                const judged = Boolean(week.predictedWinnerTeamId)
                const correct = judged && week.predictedWinnerTeamId === week.actualWinnerTeamId
                const finalScore = week.scores.map((score) => score.totalPoints).join(' – ')
                return (
                  <tr key={week.weekKey} className="text-white/90">
                    <td className="whitespace-nowrap px-4 py-3">{formatWeek(week.weekKey)}</td>
                    <td className="px-4 py-3">{predictedName}</td>
                    <td className="px-4 py-3">{actualName}</td>
                    <td className="px-4 py-3">{week.predictedProbability === null ? '—' : `${week.predictedProbability}%`}</td>
                    <td className="px-4 py-3 tabular-nums">{finalScore}</td>
                    <td className="px-4 py-3">
                      {!week.prediction
                        ? 'No saved forecast'
                        : !judged
                          ? 'No winner called'
                          : correct
                            ? 'Correct'
                            : 'Incorrect'}
                    </td>
                  </tr>
                )
              })}
              {!data?.history.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-5 text-center text-sm text-white/75">No completed competition weeks are recorded yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-white/70">
          This data-driven forecast uses real dashboard values, not randomized winner selection.
        </p>
      </div>
    </section>
  )
}
