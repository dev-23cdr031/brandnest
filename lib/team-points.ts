export type TeamPointsMember = {
  id: string
  name: string
  points: number
  isTeamLead?: boolean
  isViceCaptain?: boolean
  onBreak?: boolean
  breakReturnDays?: number
  breakReturnDate?: string
  breakDuration?: string
}
export type TeamPointsTeam<TMember extends TeamPointsMember = TeamPointsMember> = {
  id: string
  name: string
  members: TMember[]
  weeklyPoints?: { weekKey: string; points: Record<string, number> }
}

type Portrait = { src: string; position?: string }

const portraits: Record<string, Portrait> = {
  ranjith: { src: '/team/photos/ranjith-nb.jpg' }, 'ranjith nb': { src: '/team/photos/ranjith-nb.jpg' },
  'manju shri': { src: '/team/photos/manju-sri.png' }, 'manju sri': { src: '/team/photos/manju-sri.png' },
  'gokul shankar': { src: '/team/photos/gokul-shankar.jpg', position: '50% 32%' }, priyanka: { src: '/team/photos/priyanka.jpg' }, 'priyanka b': { src: '/team/photos/priyanka.jpg' },
  rhea: { src: '/team/photos/rhea.jpg' }, 'rhea r': { src: '/team/photos/rhea.jpg' }, ridhesha: { src: '/team/photos/ridhesha.jpg' },
  prakalya: { src: '/team/photos/prakalya-sb.jpg' }, 'prakalya sb': { src: '/team/photos/prakalya-sb.jpg' },
  roshini: { src: '/team/photos/roshini-m.jpg' }, 'roshini m': { src: '/team/photos/roshini-m.jpg' },
  gokulavarshini: { src: '/team/photos/gokula-varshini-k.jpg', position: '50% 28%' }, 'gokula varshini k': { src: '/team/photos/gokula-varshini-k.jpg', position: '50% 28%' },
  dhavanithi: { src: '/team/photos/dhavanithi-m.jpg', position: '50% 30%' }, 'dhavanithi m': { src: '/team/photos/dhavanithi-m.jpg', position: '50% 30%' },
  'devv sharann': { src: '/team/photos/devv-sharann.jpg' }, 'devv sharann s': { src: '/team/photos/devv-sharann.jpg' },
  keerthi: { src: '/team/photos/keerthi-ratna.jpg' }, 'keerthi ratna': { src: '/team/photos/keerthi-ratna.jpg' },
  ranjani: { src: '/team/photos/ranjani-p.jpg' }, 'ranjani p': { src: '/team/photos/ranjani-p.jpg' },
}

const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ')
export const getTeamMemberPortrait = (name: string) => portraits[normalizeName(name)]
export const getTeamMemberInitial = (name: string) => name.trim().charAt(0).toUpperCase() || '?'

type OfficialTeamMember = {
  id: string
  name: string
  role?: 'captain' | 'vice-captain'
  aliases?: string[]
}

const officialRosters: Record<string, OfficialTeamMember[]> = {
  team1: [
    { id: 't1m1', name: 'Ranjith', role: 'captain' },
    { id: 't1m2', name: 'Hariharan', role: 'vice-captain' },
    { id: 't1m3', name: 'Supriyashri' },
    { id: 't1m4', name: 'Vibhushan' },
    { id: 't1m5', name: 'Priyadharshini' },
    { id: 't1m6', name: 'Roshini' },
    { id: 't1m7', name: 'Rutraesh' },
  ],
  team2: [
    { id: 't2m1', name: 'Rhea', role: 'captain' },
    { id: 't2m2', name: 'Varshaa', role: 'vice-captain' },
    { id: 't2m3', name: 'Sajjan', aliases: ['Sajjan Rathin'] },
    { id: 't2m4', name: 'Gokul Shankar' },
    { id: 't2m5', name: 'Devv Sharan', aliases: ['Devv Sharann'] },
    { id: 't2m6', name: 'Sanjaya' },
    { id: 't2m7', name: 'Divya J' },
    { id: 't2m8', name: 'Dhanusha' },
  ],
}

const outdatedRosterNames: Record<string, Set<string>> = {
  team1: new Set(['Manju Shri', 'Gokul Shankar', 'Priyanka', 'Rhea', 'Ridhesha'].map(normalizeName)),
  team2: new Set(['Prakalya', 'Roshini', 'Dhavanithi', 'gokulavarshini', 'Devv Sharann', 'Sajjan Rathin', 'Keerthi', 'Ranjani'].map(normalizeName)),
}

/** Replaces the previous official roster once while retaining matching members' weekly points. */
export function mergeOfficialTeamRoster<T extends TeamPointsTeam>(teams: T[]): T[] {
  const savedMembers = teams.flatMap((team) =>
    team.members.map((member) => ({ team, member })),
  )
  const fallbackWeekKey = teams.find((team) => team.weeklyPoints)?.weeklyPoints?.weekKey

  return teams.map((team) => {
    const rosterKey = team.id === 'team1' || normalizeName(team.name) === 'team 1'
      ? 'team1'
      : team.id === 'team2' || normalizeName(team.name) === 'team 2'
        ? 'team2'
        : null
    if (!rosterKey) return team
    const roster = officialRosters[rosterKey]
    const outdatedNames = outdatedRosterNames[rosterKey]
    if (!team.members.some((member) => outdatedNames.has(normalizeName(member.name)))) return team

    const matchesByRoster = roster.map((officialMember) => {
      const names = new Set(
        [officialMember.name, ...(officialMember.aliases ?? [])].map(normalizeName),
      )
      const matches = savedMembers.filter(({ member }) => names.has(normalizeName(member.name)))
      return matches.find(({ team: sourceTeam }) => sourceTeam.id === team.id) ?? matches[0]
    })

    const members = roster.map((officialMember, index) => {
      const source = matchesByRoster[index]
      const existing = source?.member
      const preservedMember = source?.team.id === team.id ? existing : undefined
      const member: TeamPointsMember = {
        ...(preservedMember ?? {}),
        id: officialMember.id,
        name: officialMember.name,
        points: existing?.points ?? 0,
      }

      delete member.isTeamLead
      delete member.isViceCaptain
      if (officialMember.role === 'captain') member.isTeamLead = true
      if (officialMember.role === 'vice-captain') member.isViceCaptain = true
      return member
    })

    const weekKey = team.weeklyPoints?.weekKey ?? fallbackWeekKey
    const weeklyPoints = weekKey
      ? {
          ...(team.weeklyPoints ?? {}),
          weekKey,
          points: Object.fromEntries(
            roster.map((officialMember, index) => {
              const source = matchesByRoster[index]
              const sourcePoints = source?.team.weeklyPoints
              const points =
                sourcePoints?.weekKey === weekKey
                  ? sourcePoints.points[source.member.id] ?? 0
                  : 0
              return [officialMember.id, points]
            }),
          ),
        }
      : team.weeklyPoints

    return {
      ...team,
      members: members as T['members'],
      ...(weeklyPoints ? { weeklyPoints } : {}),
    } as T
  })
}
