'use client'

import { supabase } from '@/lib/supabase'
import type { PredictionTeam } from '@/lib/team-prediction'
import { buildWeeklyPoints, getCurrentWeekKey, getWeeklyPoints } from '@/lib/weekly-points'

export type SavablePredictionTeam = PredictionTeam & { weeksWins?: number }

async function tokenForCurrentUser() {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw new Error(`Could not verify your session: ${error.message}`)
  if (!data.session?.access_token) throw new Error('Your session has expired. Please sign in again.')
  return data.session.access_token
}

async function postPredictionAction(body: Record<string, unknown>) {
  const token = await tokenForCurrentUser()
  const response = await fetch('/api/team-prediction', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  const result = await response.json()
  if (!response.ok) {
    throw new Error(typeof result.error === 'string' ? result.error : 'The team prediction service failed.')
  }
  return result
}

export async function saveTeamsAndPrediction(teams: SavablePredictionTeam[]) {
  const weekKey = getCurrentWeekKey()
  const currentWeekTeams = teams.map((team) => ({
    ...team,
    weeklyPoints: buildWeeklyPoints(weekKey, getWeeklyPoints(team, weekKey)),
  }))
  const result = await postPredictionAction({ action: 'save', teams: currentWeekTeams })
  window.dispatchEvent(new Event('team-prediction-refresh'))
  return result
}

export async function reconcileTeamPrediction() {
  return postPredictionAction({ action: 'reconcile' })
}

export async function loadTeamPrediction() {
  const token = await tokenForCurrentUser()
  const response = await fetch('/api/team-prediction', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  const result = await response.json()
  if (!response.ok) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Could not load team prediction data.')
  }
  return result
}
