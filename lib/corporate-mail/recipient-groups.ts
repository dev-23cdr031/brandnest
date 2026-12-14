export type GroupRecipient = { email: string; name?: string }

const emailPattern = /^[^\s@<>(),;:"[\]]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/

export function normalizeGroupName(value: unknown): string | null {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) return null
  const name = value.trim()
  return name.length >= 1 && name.length <= 120 ? name : null
}

export function normalizeGroupRecipients(value: unknown): GroupRecipient[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) return null
  const seen = new Set<string>()
  const recipients: GroupRecipient[] = []

  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null
    const recipient = item as Record<string, unknown>
    if (typeof recipient.email !== 'string') return null
    const email = recipient.email.trim().toLowerCase()
    if (email.length > 254 || !emailPattern.test(email) || seen.has(email)) return null

    let name: string | undefined
    if (recipient.name !== undefined) {
      if (typeof recipient.name !== 'string' || /[\u0000-\u001f\u007f]/.test(recipient.name) || recipient.name.length > 120) {
        return null
      }
      const trimmedName = recipient.name.trim()
      if (trimmedName) name = trimmedName
    }

    seen.add(email)
    recipients.push({ email, ...(name ? { name } : {}) })
  }
  return recipients
}
