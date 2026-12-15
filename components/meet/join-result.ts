export type JoinResult = { appId: string; roomName: string; jwt: string; host: boolean }

export function validJoinResult(value: unknown): value is JoinResult {
  if (!value || typeof value !== 'object') return false
  const result = value as Record<string, unknown>
  return typeof result.appId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(result.appId)
    && typeof result.roomName === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(result.roomName)
    && typeof result.jwt === 'string' && result.jwt.length > 0 && typeof result.host === 'boolean'
}
