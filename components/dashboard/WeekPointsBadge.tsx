import { CalendarDays } from 'lucide-react'
import { getCurrentWeekKey, getWeekLabel } from '@/lib/weekly-points'

export function WeekPointsBadge({ className = '' }: { className?: string }) {
  const weekKey = getCurrentWeekKey()
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/60">
        <CalendarDays className="h-3.5 w-3.5" />
        {getWeekLabel(weekKey)}
      </span>
      <span className="text-xs font-semibold uppercase tracking-wider text-white/40">
        This week's points · resets every Monday
      </span>
    </div>
  )
}
