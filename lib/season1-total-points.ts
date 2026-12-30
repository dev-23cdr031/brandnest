export type Season1Standing = {
  id: string
  name: string
  teamName: 'Team 1' | 'Team 2'
  points: number | null
}

export const recoveredSeason1Standings: Season1Standing[] = [
  { id: 'ranjani-p', name: 'Ranjani P', teamName: 'Team 2', points: 132 },
  { id: 'ridhesha', name: 'Ridhesha', teamName: 'Team 1', points: 113 },
  { id: 'rhea', name: 'Rhea', teamName: 'Team 1', points: 75 },
  { id: 'devv-sharan', name: 'Devv Sharan', teamName: 'Team 2', points: 66 },
  { id: 'gokul-shankar', name: 'Gokul Shankar', teamName: 'Team 1', points: 39 },
  { id: 'ranjith', name: 'Ranjith', teamName: 'Team 1', points: 22 },
  { id: 'roshini', name: 'Roshini', teamName: 'Team 2', points: 10 },
  { id: 'manju-sri', name: 'Manju Sri', teamName: 'Team 1', points: 93 },
  { id: 'priyanka', name: 'Priyanka', teamName: 'Team 1', points: 78 },
  { id: 'prakalya', name: 'Prakalya', teamName: 'Team 2', points: 51 },
  { id: 'dhavanithi', name: 'Dhavanithi', teamName: 'Team 2', points: 30 },
  { id: 'gokulavarshini', name: 'Gokula Varshini', teamName: 'Team 2', points: 3 },
  { id: 'keerthi', name: 'Keerthi', teamName: 'Team 2', points: 8 },
]
