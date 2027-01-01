import { getCompetitionDateKey, getCurrentWeekKey, getWeeklyPoints } from './weekly-points'

export type PredictionMember = {
  id: string
  name: string
  points?: number
  isTeamLead?: boolean
  isViceCaptain?: boolean
  onBreak?: boolean
  breakReturnDays?: number
  breakReturnDate?: string
  breakDuration?: string
}

export type PredictionTeam = {
  id: string
  name: string
  color?: string
  members: PredictionMember[]
  weeklyPoints?: { weekKey: string; points: Record<string, number> }
}

export type PredictionTeamScore = {
  teamId: string
  teamName: string
  totalPoints: number
  memberPoints: Record<string, number>
}

export type TeamPredictionSnapshot = {
  weekKey: string
  capturedAt: string
  teamScores: PredictionTeamScore[]
  prediction: TeamPrediction
}

export type CompletedTeamWeek = {
  weekKey: string
  scores: PredictionTeamScore[]
  actualWinnerTeamId: string | null
  predictedWinnerTeamId: string | null
  predictedProbability: number | null
  prediction: TeamPrediction | null
  finalizedAt: string
}

export type TeamPrediction = {
  weekKey: string
  currentLeaderTeamId: string | null
  predictedWinnerTeamId: string | null
  teamScores: Array<{
    teamId: string
    teamName: string
    color: string
    memberCount: number
    currentPoints: number
    projectedFinalPoints: number
    probability: number
  }>
  pointsDifferenceForecast: number
  remainingDays: number
  confidence: 'Low' | 'Medium' | 'High'
  historicalWeeks: number
  currentWeekSnapshots: number
  currentWeekObservationDays: number
  generatedAt: string
  reasons: string[]
}

const DAY_MS = 24 * 60 * 60 * 1000
const ELO_MINIMUM_WEEKS = 8
const MODEL_VERSION = 'weighted-v1'

function stableTeams(teams: PredictionTeam[]): PredictionTeam[] {
  return [...teams].sort((a, b) => {
    const rank = (id: string) => (id === 'team1' ? 0 : id === 'team2' ? 1 : 2)
    return rank(a.id) - rank(b.id) || a.id.localeCompare(b.id)
  })
}

function dayOffsetInWeek(now: Date, weekKey: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  const localDate = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day))
  const [year, month, day] = weekKey.split('-').map(Number)
  return Math.max(0, Math.min(6, Math.floor((localDate - Date.UTC(year, month - 1, day)) / DAY_MS)))
}

function pointsFor(team: PredictionTeam, weekKey: string): PredictionTeamScore {
  const weekly = getWeeklyPoints(team, weekKey)
  const memberPoints = Object.fromEntries(
    team.members.map((member) => [member.id, Math.max(0, Number(weekly[member.id]) || 0)]),
  )
  return {
    teamId: team.id,
    teamName: team.name,
    totalPoints: Object.values(memberPoints).reduce((sum, points) => sum + points, 0),
    memberPoints,
  }
}

function historicalScore(week: CompletedTeamWeek, teamId: string): number | null {
  const score = week.scores.find((item) => item.teamId === teamId)
  return score ? score.totalPoints : null
}

function eloProbabilities(history: CompletedTeamWeek[], firstId: string, secondId: string) {
  let first = 1500
  let second = 1500
  let completed = 0

  for (const week of [...history].sort((a, b) => a.weekKey.localeCompare(b.weekKey))) {
    const firstScore = historicalScore(week, firstId)
    const secondScore = historicalScore(week, secondId)
    if (firstScore === null || secondScore === null) continue

    const expectedFirst = 1 / (1 + 10 ** ((second - first) / 400))
    const outcome = firstScore === secondScore ? 0.5 : firstScore > secondScore ? 1 : 0
    first += 32 * (outcome - expectedFirst)
    second += 32 * ((1 - outcome) - (1 - expectedFirst))
    completed += 1
  }

  return { first, second, completed, firstProbability: 1 / (1 + 10 ** ((second - first) / 400)) }
}

function roundedProbability(firstProbability: number): [number, number] {
  const first = Math.max(0, Math.min(100, Math.round(firstProbability * 1000) / 10))
  return [first, Math.round((100 - first) * 10) / 10]
}

export function predictWeeklyWinner(
  teams: PredictionTeam[],
  history: CompletedTeamWeek[] = [],
  snapshots: TeamPredictionSnapshot[] = [],
  now = new Date(),
): TeamPrediction | null {
  if (teams.length !== 2) return null

  const weekKey = getCurrentWeekKey(now)
  const orderedTeams = stableTeams(teams)
  const scores = orderedTeams.map((team) => pointsFor(team, weekKey))
  const [first, second] = scores
  if (!first || !second) return null

  const dayOffset = dayOffsetInWeek(now, weekKey)
  const remainingDays = 6 - dayOffset
  const elapsedDays = dayOffset + 1
  const currentWeekSnapshots = snapshots
    .filter((snapshot) => snapshot.weekKey === weekKey)
    .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt))
  const currentWeekObservationDays = new Set(
    currentWeekSnapshots.map((snapshot) => getCompetitionDateKey(new Date(snapshot.capturedAt))),
  ).size
  const validHistory = history.filter((week) =>
    week.scores.some((score) => score.teamId === first.teamId) &&
    week.scores.some((score) => score.teamId === second.teamId),
  )

  const firstMemberCount = orderedTeams[0]?.members.length ?? 0
  const secondMemberCount = orderedTeams[1]?.members.length ?? 0
  const firstPace = first.totalPoints / elapsedDays
  const secondPace = second.totalPoints / elapsedDays

  let historicalFirstPace: number | null = null
  let historicalSecondPace: number | null = null
  if (validHistory.length >= 2) {
    const recent = [...validHistory]
      .sort((a, b) => b.weekKey.localeCompare(a.weekKey))
      .slice(0, 3)
    historicalFirstPace =
      recent.reduce((sum, week) => sum + (historicalScore(week, first.teamId) ?? 0) / 7, 0) / recent.length
    historicalSecondPace =
      recent.reduce((sum, week) => sum + (historicalScore(week, second.teamId) ?? 0) / 7, 0) / recent.length
  }

  let firstObservedTrend: number | null = null
  let secondObservedTrend: number | null = null
  let firstMemberMomentum: number | null = null
  let secondMemberMomentum: number | null = null
  if (currentWeekSnapshots.length >= 2) {
    const oldest = currentWeekSnapshots[0]
    const newest = currentWeekSnapshots[currentWeekSnapshots.length - 1]
    const elapsed = (Date.parse(newest.capturedAt) - Date.parse(oldest.capturedAt)) / DAY_MS
    if (elapsed >= 0.25) {
      const oldFirst = oldest.teamScores.find((score) => score.teamId === first.teamId)
      const newFirst = newest.teamScores.find((score) => score.teamId === first.teamId)
      const oldSecond = oldest.teamScores.find((score) => score.teamId === second.teamId)
      const newSecond = newest.teamScores.find((score) => score.teamId === second.teamId)
      if (oldFirst && newFirst) {
        const changes = orderedTeams[0].members.map((member) =>
          (newFirst.memberPoints[member.id] ?? 0) - (oldFirst.memberPoints[member.id] ?? 0),
        )
        firstObservedTrend = changes.reduce((sum, change) => sum + Math.max(0, change), 0) / elapsed
        firstMemberMomentum = changes.length ? changes.filter((change) => change > 0).length / changes.length : 0
      }
      if (oldSecond && newSecond) {
        const changes = orderedTeams[1].members.map((member) =>
          (newSecond.memberPoints[member.id] ?? 0) - (oldSecond.memberPoints[member.id] ?? 0),
        )
        secondObservedTrend = changes.reduce((sum, change) => sum + Math.max(0, change), 0) / elapsed
        secondMemberMomentum = changes.length ? changes.filter((change) => change > 0).length / changes.length : 0
      }
    }
  }

  const blendedPace = (current: number, historic: number | null, observed: number | null) => {
    let pace = historic === null ? current : current * 0.8 + historic * 0.2
    if (observed !== null) pace = pace * 0.7 + observed * 0.3
    return Math.max(0, pace)
  }
  const firstForecast = first.totalPoints + blendedPace(firstPace, historicalFirstPace, firstObservedTrend) * remainingDays
  const secondForecast = second.totalPoints + blendedPace(secondPace, historicalSecondPace, secondObservedTrend) * remainingDays

  const firstParticipation = firstMemberCount
    ? Object.values(first.memberPoints).filter((points) => points > 0).length / firstMemberCount
    : 0
  const secondParticipation = secondMemberCount
    ? Object.values(second.memberPoints).filter((points) => points > 0).length / secondMemberCount
    : 0
  const streaks = (teamId: string) => {
    let count = 0
    for (const week of [...validHistory].sort((a, b) => b.weekKey.localeCompare(a.weekKey))) {
      if (week.actualWinnerTeamId !== teamId) break
      count += 1
    }
    return Math.min(count, 3)
  }
  const firstStreak = streaks(first.teamId)
  const secondStreak = streaks(second.teamId)
  const consistency = (teamId: string) => {
    const values = validHistory
      .map((week) => historicalScore(week, teamId))
      .filter((score): score is number => score !== null)
    if (values.length < 3) return null
    const mean = values.reduce((sum, score) => sum + score, 0) / values.length
    if (mean === 0) return 0
    const variance = values.reduce((sum, score) => sum + (score - mean) ** 2, 0) / values.length
    return 1 / (1 + Math.sqrt(variance) / mean)
  }
  const firstConsistency = consistency(first.teamId)
  const secondConsistency = consistency(second.teamId)

  const rawMargin =
    firstForecast -
    secondForecast +
    (firstParticipation - secondParticipation) * 2 +
    (firstStreak - secondStreak) * 1.5 +
    ((firstMemberMomentum ?? 0) - (secondMemberMomentum ?? 0)) * 1.5 +
    (firstConsistency !== null && secondConsistency !== null
      ? (firstConsistency - secondConsistency) * 2
      : 0)
  const completedMargins = validHistory
    .map((week) => {
      const firstScore = historicalScore(week, first.teamId)
      const secondScore = historicalScore(week, second.teamId)
      return firstScore === null || secondScore === null ? null : firstScore - secondScore
    })
    .filter((margin): margin is number => margin !== null)
  const meanMargin = completedMargins.length
    ? completedMargins.reduce((sum, margin) => sum + margin, 0) / completedMargins.length
    : 0
  const variance = completedMargins.length
    ? completedMargins.reduce((sum, margin) => sum + (margin - meanMargin) ** 2, 0) / completedMargins.length
    : 0
  const probabilityScale = completedMargins.length >= 4 ? Math.max(10, Math.sqrt(variance)) : 25
  let firstProbability = 1 / (1 + Math.exp(-rawMargin / probabilityScale))

  const elo = eloProbabilities(validHistory, first.teamId, second.teamId)
  if (elo.completed >= ELO_MINIMUM_WEEKS) {
    firstProbability = firstProbability * 0.8 + elo.firstProbability * 0.2
  }
  const [firstPercent, secondPercent] = roundedProbability(firstProbability)
  const predictedWinnerTeamId =
    Math.abs(firstPercent - secondPercent) < 0.1
      ? null
      : firstPercent > secondPercent
        ? first.teamId
        : second.teamId
  const currentLeaderTeamId =
    first.totalPoints === second.totalPoints
      ? null
      : first.totalPoints > second.totalPoints
        ? first.teamId
        : second.teamId

  const confidence: TeamPrediction['confidence'] =
    validHistory.length >= ELO_MINIMUM_WEEKS &&
    currentWeekObservationDays >= 3 &&
    Math.max(firstPercent, secondPercent) >= 80
      ? 'High'
      : validHistory.length >= 3 && currentWeekObservationDays >= 2
        ? 'Medium'
        : 'Low'

  const reasons: string[] = []
  const leader = currentLeaderTeamId === first.teamId ? first : currentLeaderTeamId === second.teamId ? second : null
  if (leader) {
    const margin = Math.abs(first.totalPoints - second.totalPoints)
    reasons.push(`${leader.teamName} currently leads by ${margin.toFixed(1)} points.`)
  } else {
    reasons.push('The current scores are tied.')
  }

  if (firstPace !== secondPace) {
    const faster = firstPace > secondPace ? orderedTeams[0] : orderedTeams[1]
    reasons.push(`${faster.name} has the higher current average scoring pace.`)
  }
  if (firstMemberMomentum !== null && secondMemberMomentum !== null && firstMemberMomentum !== secondMemberMomentum) {
    const broaderMomentum = firstMemberMomentum > secondMemberMomentum ? orderedTeams[0] : orderedTeams[1]
    reasons.push(`${broaderMomentum.name} has more members with point gains across the saved weekly snapshots.`)
  }
  if (validHistory.length > 0) {
    const firstWins = validHistory.filter((week) => week.actualWinnerTeamId === first.teamId).length
    const secondWins = validHistory.filter((week) => week.actualWinnerTeamId === second.teamId).length
    if (firstWins !== secondWins) {
      const stronger = firstWins > secondWins ? orderedTeams[0] : orderedTeams[1]
      reasons.push(`${stronger.name} has more wins in the ${validHistory.length} completed week${validHistory.length === 1 ? '' : 's'} recorded.`)
    }
    if (firstConsistency !== null && secondConsistency !== null && Math.abs(firstConsistency - secondConsistency) >= 0.1) {
      const steadier = firstConsistency > secondConsistency ? orderedTeams[0] : orderedTeams[1]
      reasons.push(`${steadier.name} has been more consistent across the completed weekly scores recorded.`)
    }
  }
  if (validHistory.length < 2) {
    reasons.push('Historical trend, consistency, streak, and Elo signals are limited until more real weeks are completed.')
  }
  if (Math.abs(firstPercent - secondPercent) <= 10) {
    reasons.push('Both teams are closely matched; the final result remains uncertain.')
  } else if (predictedWinnerTeamId) {
    const likely = predictedWinnerTeamId === first.teamId ? orderedTeams[0] : orderedTeams[1]
    reasons.push(`${likely.name} is favored by the current score and available scoring-rate evidence; this is an estimate, not a guarantee.`)
  }

  return {
    weekKey,
    currentLeaderTeamId,
    predictedWinnerTeamId,
    teamScores: orderedTeams.map((team, index) => {
      const score = scores[index]
      return {
        teamId: team.id,
        teamName: team.name,
        color: team.color ?? (index === 0 ? 'red' : 'blue'),
        memberCount: team.members.length,
        currentPoints: score?.totalPoints ?? 0,
        projectedFinalPoints: Math.round((index === 0 ? firstForecast : secondForecast) * 10) / 10,
        probability: index === 0 ? firstPercent : secondPercent,
      }
    }),
    pointsDifferenceForecast: Math.round((firstForecast - secondForecast) * 10) / 10,
    remainingDays,
    confidence,
    historicalWeeks: validHistory.length,
    currentWeekSnapshots: currentWeekSnapshots.length,
    currentWeekObservationDays,
    generatedAt: now.toISOString(),
    reasons,
  }
}

export function getPredictionAccuracy(history: CompletedTeamWeek[]) {
  const judged = history.filter((week) => week.predictedWinnerTeamId)
  const correct = judged.filter((week) => week.predictedWinnerTeamId === week.actualWinnerTeamId).length
  const incorrect = judged.length - correct
  const teamWise = new Map<string, {
    predictions: number
    correct: number
    actualWins: number
    completedWeeks: number
  }>()

  for (const week of history) {
    for (const score of week.scores) {
      const record = teamWise.get(score.teamId) ?? {
        predictions: 0,
        correct: 0,
        actualWins: 0,
        completedWeeks: 0,
      }
      record.completedWeeks += 1
      if (week.actualWinnerTeamId === score.teamId) record.actualWins += 1
      if (week.predictedWinnerTeamId === score.teamId) {
        record.predictions += 1
        if (week.actualWinnerTeamId === score.teamId) record.correct += 1
      }
      teamWise.set(score.teamId, record)
    }
  }

  return {
    total: judged.length,
    correct,
    incorrect,
    accuracy: judged.length ? Math.round((correct / judged.length) * 1000) / 10 : null,
    teamWise: Object.fromEntries(teamWise),
  }
}

export function hasPredictionChanged(previous: TeamPrediction | null, current: TeamPrediction): boolean {
  if (!previous) return false
  const summary = (prediction: TeamPrediction) => ({
    currentLeaderTeamId: prediction.currentLeaderTeamId,
    predictedWinnerTeamId: prediction.predictedWinnerTeamId,
    teamScores: prediction.teamScores.map((team) => ({
      teamId: team.teamId,
      memberCount: team.memberCount,
      currentPoints: team.currentPoints,
      projectedFinalPoints: team.projectedFinalPoints,
      probability: team.probability,
    })),
    pointsDifferenceForecast: prediction.pointsDifferenceForecast,
    remainingDays: prediction.remainingDays,
    confidence: prediction.confidence,
  })
  return JSON.stringify(summary(previous)) !== JSON.stringify(summary(current))
}

export const predictionModelVersion = MODEL_VERSION
