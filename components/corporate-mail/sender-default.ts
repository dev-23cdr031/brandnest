export function preferredSenderId(identities: Record<string, unknown>[]): string {
  const identity = identities.find((item) =>
    typeof item.email === 'string' && item.email.toLowerCase() === 'noreply@brandnest.in' &&
    typeof item.id === 'string' && !!item.verified_at
  )
  return typeof identity?.id === 'string' ? identity.id : ''
}
