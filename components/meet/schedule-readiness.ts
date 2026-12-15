export function scheduleReadiness(listLoaded: boolean, loading: boolean, saving: boolean): 'checking' | 'unavailable' | 'saving' | 'ready' {
  if (loading) return 'checking'
  if (!listLoaded) return 'unavailable'
  if (saving) return 'saving'
  return 'ready'
}
