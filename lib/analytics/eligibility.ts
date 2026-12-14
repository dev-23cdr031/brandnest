import type { SupabaseClient } from '@supabase/supabase-js'

/** Recheck on every auth transition; never expose account information to analytics. */
export function watchAnalyticsEligibility(
  auth: SupabaseClient['auth'],
  isAdmin: (email: string) => boolean,
  onChange: (eligible: boolean) => void,
) {
  let generation = 0
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const recheck = () => {
    const current = ++generation
    onChange(false)
    if (timer) clearTimeout(timer)
    // Supabase auth callbacks must return before making another auth call.
    timer = setTimeout(async () => {
      try {
        const { data: { session }, error } = await auth.getSession()
        if (error || stopped || generation !== current) return
        if (!session) {
          onChange(true)
          return
        }
        const result = await auth.getUser()
        if (stopped || generation !== current || result.error || !result.data.user?.email) return
        onChange(!isAdmin(result.data.user.email))
      } catch { /* Fail closed when auth status cannot be established. */ }
    }, 0)
  }

  const { data: { subscription } } = auth.onAuthStateChange(recheck)
  recheck()
  return {
    recheck,
    stop: () => {
      stopped = true
      generation++
      if (timer) clearTimeout(timer)
      subscription.unsubscribe()
      onChange(false)
    },
  }
}
