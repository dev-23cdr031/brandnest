export type DeliveryMode = 'standard' | 'private_bulk'

export function deliveryModeError(mode: DeliveryMode, cc: string, bcc: string): string | null {
  if (mode === 'private_bulk' && (cc.trim() || bcc.trim())) {
    return 'Private bulk does not support CC or BCC. Remove those addresses or choose standard delivery.'
  }
  return null
}
