import type { Metadata } from 'next'
import { Award, Trophy } from 'lucide-react'
import { Navbar } from '@/components/Navbar'
import { Footer } from '@/components/Footer'
import { WhatsAppButton } from '@/components/WhatsAppButton'
import { TeamMemberAvatar } from '@/components/TeamMemberAvatar'
import { recoveredSeason1Standings } from '@/lib/season1-total-points'

export const metadata: Metadata = {
  title: 'Brandnest Records | Public Achievements',
  description:
    'Explore Brandnest individual records across points, revenue, captain wins, and season averages.',
}

type RecordRow = {
  rank: number
  name: string
  value?: string
}

type RecordSection = {
  number: string
  title: string
  eyebrow: string
  caption: string
  valueHeader?: string
  rows: RecordRow[]
  icon: typeof Trophy
}

const ranjani = recoveredSeason1Standings.find((standing) => standing.id === 'ranjani-p')
const ridhesha = recoveredSeason1Standings.find((standing) => standing.id === 'ridhesha')

const records: RecordSection[] = [
  {
    number: '01',
    title: 'Top points scorer in a single season',
    eyebrow: 'Season total',
    caption: 'Top Season 1 points scorers',
    valueHeader: 'Points',
    icon: Award,
    rows: [
      { rank: 1, name: 'Ranjani', value: `${ranjani?.points ?? 132} pts` },
      { rank: 2, name: 'Ridhesha', value: `${ridhesha?.points ?? 113} pts` },
    ],
  },
  {
    number: '02',
    title: 'Top scorer in a single week',
    eyebrow: 'Weekly high',
    caption: 'Top scorers in a single week',
    valueHeader: 'Points',
    icon: Trophy,
    rows: [
      { rank: 1, name: 'Ranjani', value: '67 pts' },
      { rank: 2, name: 'Rhea', value: '42 pts' },
    ],
  },
  {
    number: '03',
    title: 'Top scorer per day',
    eyebrow: 'Daily high',
    caption: 'Top scorers in a single day',
    valueHeader: 'Points',
    icon: Award,
    rows: [
      { rank: 1, name: 'Ranjani', value: '52 pts' },
      { rank: 2, name: 'Rhea', value: '37 pts' },
    ],
  },
  {
    number: '04',
    title: 'Most revenue generated for the company',
    eyebrow: 'Revenue record',
    caption: 'Individuals with the most revenue generated',
    icon: Award,
    rows: [
      { rank: 1, name: 'Priyanka' },
      { rank: 2, name: 'Ranjith' },
    ],
  },
  {
    number: '05',
    title: 'Most wins as a captain per season',
    eyebrow: 'Captain record',
    caption: 'Most week wins as captain in a season',
    valueHeader: 'Week wins',
    icon: Award,
    rows: [
      { rank: 1, name: 'Ranjani', value: '5 wins' },
      { rank: 2, name: 'Rhea', value: '3 wins' },
    ],
  },
  {
    number: '06',
    title: 'Best average points in a season',
    eyebrow: 'Average record',
    caption: 'Best average points in a season',
    valueHeader: 'Average',
    icon: Trophy,
    rows: [
      { rank: 1, name: 'Ranjani', value: '27 avg' },
      { rank: 2, name: 'Rhea', value: '25.6 avg' },
    ],
  },
]

export default function RecordPage() {
  return (
    <main className="min-h-screen bg-[#080808] text-white">
      <Navbar />

      <div className="relative overflow-hidden pt-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[38rem] bg-[radial-gradient(circle_at_50%_-12%,rgba(220,38,38,0.22),transparent_36%),linear-gradient(180deg,rgba(255,255,255,0.025),transparent)]"
        />

        <div className="relative mx-auto max-w-7xl px-4 pb-20 pt-14 sm:px-6 sm:pb-24 sm:pt-20 lg:px-8">
          <header className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-red-500/25 bg-red-500/[0.08] px-4 py-2 text-xs font-bold uppercase tracking-[0.22em] text-red-200">
              <Trophy className="h-4 w-4" aria-hidden="true" />
              Public achievements
            </div>
            <h1 className="mt-5 text-4xl font-black tracking-tight text-white sm:text-6xl">
              Brandnest <span className="text-red-500">Records</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-white/70 sm:text-lg">
              Individual milestones that define performance, leadership, and impact across Brandnest.
            </p>
          </header>

          <div className="mt-12 grid grid-cols-1 gap-5 sm:mt-16 lg:grid-cols-2">
            {records.map((record) => (
              <RecordCard key={record.number} record={record} />
            ))}
          </div>
        </div>
      </div>

      <Footer />
      <WhatsAppButton />
    </main>
  )
}

function RecordCard({ record }: { record: RecordSection }) {
  const Icon = record.icon

  return (
    <section
      aria-labelledby={`record-${record.number}`}
      className="relative min-w-0 overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101011] shadow-[0_18px_50px_rgba(0,0,0,0.22)]"
    >
      <div aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-red-500 via-red-700 to-amber-400/70" />
      <header className="flex items-start gap-4 border-b border-white/[0.08] px-5 py-5 sm:px-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-300/20 bg-amber-400/[0.08] text-amber-300">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-red-300">
            {record.number} · {record.eyebrow}
          </p>
          <h2 id={`record-${record.number}`} className="mt-1.5 text-lg font-black leading-snug text-white sm:text-xl">
            {record.title}
          </h2>
        </div>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[320px] border-collapse text-left">
          <caption className="sr-only">{record.caption}</caption>
          <thead>
            <tr className="border-b border-white/[0.07] text-[11px] font-bold uppercase tracking-[0.16em] text-white/55">
              <th scope="col" className="w-24 px-5 py-3 sm:px-6">Rank</th>
              <th scope="col" className="px-2 py-3">Name</th>
              {record.valueHeader && (
                <th scope="col" className="px-5 py-3 text-right sm:px-6">{record.valueHeader}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {record.rows.map((row) => (
              <tr key={row.rank} className="border-b border-white/[0.06] last:border-b-0">
                <td className="px-5 py-4 sm:px-6">
                  <span
                    className={`inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-sm font-black ${
                      row.rank === 1
                        ? 'border-amber-300/30 bg-amber-400/[0.1] text-amber-200'
                        : 'border-white/10 bg-white/[0.04] text-white/80'
                    }`}
                    aria-label={`Rank ${row.rank}`}
                  >
                    #{row.rank}
                  </span>
                </td>
                <th scope="row" className="px-2 py-4 text-sm font-bold text-white sm:text-base">
                  <span className="flex items-center gap-3">
                    <span aria-hidden="true">
                      <TeamMemberAvatar name={row.name} className="h-8 w-8 sm:h-9 sm:w-9" />
                    </span>
                    <span>{row.name}</span>
                  </span>
                </th>
                {record.valueHeader && (
                  <td className="whitespace-nowrap px-5 py-4 text-right text-sm font-semibold text-white/80 sm:px-6">
                    {row.value}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
