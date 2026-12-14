import 'server-only'
import { db } from '@/lib/corporate-mail/server'

export async function queueMessage(messageId: string) {
  if (!db) throw new Error('Unavailable')
  const { data: queued, error } = await db.rpc('corporate_mail_queue_message', { p_message_id: messageId })
  if (error) throw error
  if (queued !== true) return false
  return true
}
