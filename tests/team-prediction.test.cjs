const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

function load(file, imports = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const exports = {}
  vm.runInNewContext(code, {
    exports,
    require: (name) => {
      if (!(name in imports)) throw new Error(`Unexpected import: ${name}`)
      return imports[name]
    },
  })
  return exports
}

const weeklyPoints = load('lib/weekly-points.ts')
const model = load('lib/team-prediction.ts', { './weekly-points': weeklyPoints })

function teams(points1 = { a: 50, b: 20 }, points2 = { c: 45, d: 10 }) {
  return [
    {
      id: 'team1',
      name: 'Team 1',
      color: 'red',
      members: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
      weeklyPoints: { weekKey: '2027-01-04', points: points1 },
    },
    {
      id: 'team2',
      name: 'Team 2',
      color: 'blue',
      members: [{ id: 'c', name: 'C' }, { id: 'd', name: 'D' }],
      weeklyPoints: { weekKey: '2027-01-04', points: points2 },
    },
  ]
}

test('competition week uses Monday through Sunday in the canonical India timezone', () => {
  assert.equal(weeklyPoints.getCurrentWeekKey(new Date('2027-01-03T18:29:59.999Z')), '2026-12-28')
  assert.equal(weeklyPoints.getCurrentWeekKey(new Date('2027-01-03T18:30:00.000Z')), '2027-01-04')
  assert.equal(weeklyPoints.getCurrentWeekKey(new Date('2027-01-09T18:29:59.999Z')), '2027-01-04')
  assert.equal(weeklyPoints.getCurrentWeekKey(new Date('2027-01-10T18:30:00.000Z')), '2027-01-11')
})

test('forecast is deterministic and produces normalized probabilities and bounded estimates', () => {
  const now = new Date('2027-01-06T08:00:00.000Z')
  const first = model.predictWeeklyWinner(teams(), [], [], now)
  const second = model.predictWeeklyWinner(teams(), [], [], now)

  assert.deepEqual(JSON.parse(JSON.stringify(first)), JSON.parse(JSON.stringify(second)))
  assert.equal(first.weekKey, '2027-01-04')
  assert.equal(first.remainingDays, 4)
  assert.equal(first.confidence, 'Low')
  assert.equal(first.teamScores.reduce((sum, team) => sum + team.probability, 0), 100)
  assert.ok(first.teamScores.every((team) => team.probability >= 0 && team.probability <= 100))
  assert.ok(first.teamScores.every((team) => team.projectedFinalPoints >= team.currentPoints))
})

test('a tied score with symmetric evidence remains an explicit no-call', () => {
  const prediction = model.predictWeeklyWinner(
    teams({ a: 10, b: 10 }, { c: 10, d: 10 }),
    [],
    [],
    new Date('2027-01-06T08:00:00.000Z'),
  )

  assert.equal(prediction.currentLeaderTeamId, null)
  assert.equal(prediction.predictedWinnerTeamId, null)
  assert.equal(prediction.teamScores.map((team) => team.probability).join(','), '50,50')
  assert.ok(prediction.reasons.some((reason) => reason.includes('tied')))
})

test('changed status reacts to forecast changes but ignores its generation timestamp', () => {
  const prediction = model.predictWeeklyWinner(teams(), [], [], new Date('2027-01-06T08:00:00.000Z'))
  assert.equal(model.hasPredictionChanged({ ...prediction, generatedAt: '2027-01-06T09:00:00.000Z' }, prediction), false)
  assert.equal(model.hasPredictionChanged({
    ...prediction,
    teamScores: prediction.teamScores.map((team, index) => ({
      ...team,
      probability: index === 0 ? team.probability - 1 : team.probability + 1,
    })),
  }, prediction), true)
  assert.equal(model.hasPredictionChanged(null, prediction), false)
})

test('historical results and saved snapshots raise confidence only when evidence is sufficient', () => {
  const history = Array.from({ length: 8 }, (_, index) => ({
    weekKey: new Date(Date.UTC(2026, 9, 5 + index * 7)).toISOString().slice(0, 10),
    scores: [
      { teamId: 'team1', teamName: 'Team 1', totalPoints: 140 + index, memberPoints: {} },
      { teamId: 'team2', teamName: 'Team 2', totalPoints: 60, memberPoints: {} },
    ],
    actualWinnerTeamId: 'team1',
    predictedWinnerTeamId: 'team1',
    predictedProbability: 95,
    prediction: null,
    finalizedAt: '2026-12-01T00:00:00.000Z',
  }))
  const snapshots = [
    '2027-01-04T09:00:00.000Z',
    '2027-01-05T09:00:00.000Z',
    '2027-01-06T09:00:00.000Z',
  ].map((capturedAt) => ({
    weekKey: '2027-01-04',
    capturedAt,
    teamScores: [
      { teamId: 'team1', teamName: 'Team 1', totalPoints: 70, memberPoints: { a: 50, b: 20 } },
      { teamId: 'team2', teamName: 'Team 2', totalPoints: 55, memberPoints: { c: 45, d: 10 } },
    ],
    prediction: null,
  }))

  const prediction = model.predictWeeklyWinner(
    teams(),
    history,
    snapshots,
    new Date('2027-01-07T08:00:00.000Z'),
  )
  assert.equal(prediction.historicalWeeks, 8)
  assert.equal(prediction.currentWeekSnapshots, 3)
  assert.equal(prediction.confidence, 'High')
})

test('accuracy counts only completed weeks with a saved winner prediction', () => {
  const history = [
    {
      weekKey: '2026-12-07',
      scores: [
        { teamId: 'team1', teamName: 'Team 1', totalPoints: 90, memberPoints: {} },
        { teamId: 'team2', teamName: 'Team 2', totalPoints: 30, memberPoints: {} },
      ],
      actualWinnerTeamId: 'team1',
      predictedWinnerTeamId: 'team1',
      predictedProbability: 80,
      prediction: null,
      finalizedAt: '2026-12-14T00:00:00.000Z',
    },
    {
      weekKey: '2026-12-14',
      scores: [
        { teamId: 'team1', teamName: 'Team 1', totalPoints: 10, memberPoints: {} },
        { teamId: 'team2', teamName: 'Team 2', totalPoints: 60, memberPoints: {} },
      ],
      actualWinnerTeamId: 'team2',
      predictedWinnerTeamId: 'team1',
      predictedProbability: 55,
      prediction: null,
      finalizedAt: '2026-12-21T00:00:00.000Z',
    },
    {
      weekKey: '2026-12-21',
      scores: [
        { teamId: 'team1', teamName: 'Team 1', totalPoints: 15, memberPoints: {} },
        { teamId: 'team2', teamName: 'Team 2', totalPoints: 15, memberPoints: {} },
      ],
      actualWinnerTeamId: null,
      predictedWinnerTeamId: null,
      predictedProbability: null,
      prediction: null,
      finalizedAt: '2026-12-28T00:00:00.000Z',
    },
  ]

  const accuracy = model.getPredictionAccuracy(history)
  assert.equal(accuracy.total, 2)
  assert.equal(accuracy.correct, 1)
  assert.equal(accuracy.incorrect, 1)
  assert.equal(accuracy.accuracy, 50)
  assert.equal(accuracy.teamWise.team1.actualWins, 1)
  assert.equal(accuracy.teamWise.team2.actualWins, 1)
})
