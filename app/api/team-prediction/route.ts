import { NextRequest, NextResponse } from 'next/server'
import { isAdminEmail, getRole } from '@/lib/roles'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { getCompetitionDateKey, getCurrentWeekKey, getWeeklyPoints } from '@/lib/weekly-points'
import {
  getPredictionAccuracy,
  hasPredictionChanged,
  predictWeeklyWinner,
  predictionModelVersion,
  type CompletedTeamWeek,
  type PredictionMember,
  type PredictionTeam,
  type PredictionTeamScore,
  type TeamPrediction,
  type TeamPredictionSnapshot,
} from '@/lib/team-prediction'

export const dynamic = 'force-dynamic'

const response = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function validString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength
}

function parseMembers(value: unknown) {
  if (!Array.isArray(value) || value.length > 100) return null
  const parsed: PredictionMember[] = []
  for (const rawMember of value) {
    if (!isObject(rawMember) || !validString(rawMember.id, 100) || !validString(rawMember.name, 120)) return null
    const member: PredictionMember = {
      id: rawMember.id.trim(),
      name: rawMember.name.trim(),
    }
    if (rawMember.points !== undefined && rawMember.points !== null) {
      if (typeof rawMember.points !== 'number' || !Number.isFinite(rawMember.points) || rawMember.points < 0 || rawMember.points > 100000000) return null
      member.points = rawMember.points
    }
    for (const key of ['isTeamLead', 'isViceCaptain', 'onBreak'] as const) {
      if (rawMember[key] !== undefined && rawMember[key] !== null) {
        if (typeof rawMember[key] !== 'boolean') return null
        member[key] = rawMember[key]
      }
    }
    if (rawMember.breakReturnDays !== undefined && rawMember.breakReturnDays !== null) {
      if (typeof rawMember.breakReturnDays !== 'number' || !Number.isFinite(rawMember.breakReturnDays)) return null
      member.breakReturnDays = rawMember.breakReturnDays
    }
    for (const key of ['breakReturnDate', 'breakDuration'] as const) {
      if (rawMember[key] !== undefined && rawMember[key] !== null) {
        if (typeof rawMember[key] !== 'string' || rawMember[key].length > 100) return null
        member[key] = rawMember[key]
      }
    }
    parsed.push(member)
  }
  return parsed
}

function parseWeeklyPoints(value: unknown, currentWeek: string) {
  if (!isObject(value) || value.weekKey !== currentWeek || !isObject(value.points)) return null
  const points: Record<string, number> = {}
  for (const [memberId, score] of Object.entries(value.points)) {
    if (!memberId || memberId.length > 100 || typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100000000) return null
    points[memberId] = score
  }
  return { weekKey: currentWeek, points }
}

function parseTeams(value: unknown, currentWeek: string): Array<PredictionTeam & { weeksWins: number }> | null {
  if (!Array.isArray(value) || value.length !== 2) return null
  const parsed = []
  for (const rawTeam of value) {
    if (!isObject(rawTeam) || (rawTeam.id !== 'team1' && rawTeam.id !== 'team2')) return null
    if (!validString(rawTeam.name, 100) || !validString(rawTeam.color, 40)) return null
    const members = parseMembers(rawTeam.members)
    const weeklyPoints = parseWeeklyPoints(rawTeam.weeklyPoints, currentWeek)
    const weeksWins = rawTeam.weeksWins === undefined || rawTeam.weeksWins === null ? 0 : rawTeam.weeksWins
    if (!members || !weeklyPoints || typeof weeksWins !== 'number' || !Number.isInteger(weeksWins) || weeksWins < 0) return null
    if (new Set(members.map((member) => member.id)).size !== members.length) return null
    parsed.push({
      id: rawTeam.id,
      name: rawTeam.name.trim(),
      color: rawTeam.color,
      members,
      weeklyPoints,
      weeksWins,
    })
  }
  return new Set(parsed.map((team) => team.id)).size === 2 ? parsed : null
}

async function authenticatedUser(request: NextRequest) {
  if (!supabaseAdmin) return { error: response({ error: 'Prediction storage is not configured.' }, 503) }
  const match = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') || '')
  if (!match) return { error: response({ error: 'Sign in to view team predictions.' }, 401) }
  const { data, error } = await supabaseAdmin.auth.getUser(match[1])
  if (error || !data.user?.email) return { error: response({ error: 'Your session is invalid or expired.' }, 401) }
  const role = getRole(data.user.email)
  if (!['admin', 'hr', 'crm', 'tester', 'developer'].includes(role)) {
    return { error: response({ error: 'You do not have access to team predictions.' }, 403) }
  }
  return { user: data.user, isAdmin: isAdminEmail(data.user.email) }
}

function scoreSnapshot(teams: PredictionTeam[], weekKey: string): PredictionTeamScore[] {
  return [...teams]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((team) => {
      const weekly = getWeeklyPoints(team, weekKey)
      const memberPoints = Object.fromEntries(
        [...team.members]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((member) => [member.id, weekly[member.id] ?? 0]),
      )
      return {
        teamId: team.id,
        teamName: team.name,
        totalPoints: Object.values(memberPoints).reduce((sum, score) => sum + score, 0),
        memberPoints,
      }
    })
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (isObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

async function loadPredictionData() {
  if (!supabaseAdmin) throw new Error('Prediction storage is not configured.')
  const weekKey = getCurrentWeekKey()
  const [teamsResult, snapshotsResult] = await Promise.all([
    supabaseAdmin.from('teams').select('*').in('id', ['team1', 'team2']),
    supabaseAdmin
      .from('team_prediction_snapshots')
      .select('*')
      .eq('week_key', weekKey)
      .order('captured_at', { ascending: true })
      .limit(1000),
  ])
  const failure = teamsResult.error || snapshotsResult.error
  if (failure) throw failure
  const historyRows: Record<string, unknown>[] = []
  for (let from = 0; ; from += 500) {
    const { data, error } = await supabaseAdmin
      .from('team_week_results')
      .select('*')
      .order('week_key', { ascending: false })
      .range(from, from + 499)
    if (error) throw error
    const page = data ?? []
    historyRows.push(...page)
    if (page.length < 500) break
  }
  const teams = (teamsResult.data ?? []) as PredictionTeam[]
  const history = historyRows.map((row) => ({
    weekKey: row.week_key,
    scores: row.scores as PredictionTeamScore[],
    actualWinnerTeamId: row.actual_winner_team_id,
    predictedWinnerTeamId: row.predicted_winner_team_id,
    predictedProbability: row.predicted_probability === null ? null : Number(row.predicted_probability),
    prediction: row.prediction as TeamPrediction | null,
    finalizedAt: row.finalized_at,
  })) as CompletedTeamWeek[]
  const snapshots = (snapshotsResult.data ?? []).map((row) => ({
    weekKey: row.week_key,
    capturedAt: row.captured_at,
    teamScores: row.team_scores as PredictionTeamScore[],
    prediction: row.prediction as TeamPrediction,
  })) as TeamPredictionSnapshot[]
  const prediction = predictWeeklyWinner(teams, history, snapshots)
  if (!prediction) throw new Error('Team prediction requires both competition teams to be present.')
  return { weekKey, teams, history, snapshots, prediction }
}

async function recordPrediction(
  prediction: TeamPrediction,
  teams: PredictionTeam[],
  history: CompletedTeamWeek[],
  snapshots: TeamPredictionSnapshot[],
) {
  if (!supabaseAdmin) throw new Error('Prediction storage is not configured.')
  const previous = snapshots[snapshots.length - 1]
  const changed = previous ? hasPredictionChanged(previous.prediction, prediction) : false
  const teamScores = scoreSnapshot(teams, prediction.weekKey)
  const currentDay = getCompetitionDateKey(new Date(prediction.generatedAt))
  const previousDay = previous ? getCompetitionDateKey(new Date(previous.capturedAt)) : null
  const shouldSave =
    !previous ||
    stableJson(previous.teamScores) !== stableJson(teamScores) ||
    previousDay !== currentDay
  let lastUpdatedAt = previous?.capturedAt ?? null
  if (shouldSave) {
    const capturedAt = prediction.generatedAt
    const { error } = await supabaseAdmin.from('team_prediction_snapshots').insert({
      week_key: prediction.weekKey,
      model_version: predictionModelVersion,
      prediction,
      team_scores: teamScores,
      captured_at: capturedAt,
    })
    if (error) throw error
    lastUpdatedAt = capturedAt
  }
  return {
    prediction,
    predictionChanged: changed,
    lastUpdatedAt,
    isPersisted: true,
    history,
    accuracy: getPredictionAccuracy(history),
    snapshots: shouldSave
      ? [...snapshots, {
          weekKey: prediction.weekKey,
          capturedAt: lastUpdatedAt ?? prediction.generatedAt,
          teamScores,
          prediction,
        }]
      : snapshots,
  }
}

export async function GET(request: NextRequest) {
  const auth = await authenticatedUser(request)
  if ('error' in auth) return auth.error
  try {
    const bundle = await loadPredictionData()
    const latest = bundle.snapshots[bundle.snapshots.length - 1]
    return response({
      prediction: bundle.prediction,
      predictionChanged: latest ? hasPredictionChanged(latest.prediction, bundle.prediction) : false,
      lastUpdatedAt: latest?.capturedAt ?? null,
      isPersisted: Boolean(latest),
      history: bundle.history,
      accuracy: getPredictionAccuracy(bundle.history),
      snapshots: bundle.snapshots,
    })
  } catch (error) {
    console.error('Failed to load team prediction data:', error)
    return response({ error: 'Could not load team prediction data. Please try again.' }, 503)
  }
}

export async function POST(request: NextRequest) {
  const auth = await authenticatedUser(request)
  if ('error' in auth) return auth.error
  if (!auth.isAdmin) return response({ error: 'Only admins can save team points or finalize a competition week.' }, 403)
  if (!supabaseAdmin) return response({ error: 'Prediction storage is not configured.' }, 503)
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return response({ error: 'Send a JSON request.' }, 400)
  }

  let saved = false
  let committed = false
  try {
    const text = await request.text()
    if (text.length > 120_000) return response({ error: 'The team update is too large.' }, 413)
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      return response({ error: 'The request body is not valid JSON.' }, 400)
    }
    if (!isObject(body) || (body.action !== 'save' && body.action !== 'reconcile')) {
      return response({ error: 'Invalid team prediction request.' }, 400)
    }

    const weekKey = getCurrentWeekKey()
    const teams = body.action === 'save' ? parseTeams(body.teams, weekKey) : null
    if (body.action === 'save' && !teams) {
      return response({ error: 'Team data is invalid or belongs to a different competition week.' }, 400)
    }

    const { error: saveError } = await supabaseAdmin.rpc('save_team_points_and_archive', {
      p_current_week: weekKey,
      p_teams: teams,
    })
    if (saveError) throw saveError
    saved = body.action === 'save'
    committed = true

    const bundle = await loadPredictionData()
    const result = await recordPrediction(bundle.prediction, bundle.teams, bundle.history, bundle.snapshots)
    return response({ ...result, saved })
  } catch (error) {
    console.error('Failed to save or refresh team prediction:', error)
    return response({
      error: saved
        ? 'Team points were saved, but the prediction snapshot could not be updated.'
        : committed
          ? 'The previous week was archived, but the current prediction could not be refreshed.'
          : 'Could not save team points or finalize the previous week. Team values were not changed.',
      saved,
    }, 503)
  }
}
