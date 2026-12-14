export function canRetryFailedMessage(
  status: string,
  deliveries: Record<string, unknown>[],
): boolean {
  if (status !== 'failed' || !deliveries.length) return false
  const terminalStatuses = new Set(['failed', 'delivered', 'bounced', 'complained'])
  if (deliveries.some((delivery) => typeof delivery.status !== 'string' || !terminalStatuses.has(delivery.status))) return false
  const failed = deliveries.filter((delivery) => delivery.status === 'failed')
  return failed.length > 0 && failed.every((delivery) =>
    typeof delivery.attempt_count === 'number' && Number.isInteger(delivery.attempt_count) &&
    delivery.attempt_count >= 0 && delivery.attempt_count < 5
  )
}
