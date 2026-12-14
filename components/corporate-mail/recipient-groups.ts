export type GroupRecipient = { email: string; name?: string }
export type RecipientGroup = { id: string; name: string; recipients: GroupRecipient[] }

export function recipientsFromInput(value: string): GroupRecipient[] {
  return value.split(/[\n,;]+/).map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const named = entry.match(/^(.+?)\s*<([^<>]+)>$/)
    return named ? { name: named[1].trim(), email: named[2].trim() } : { email: entry }
  })
}

export function appendGroupRecipients(to: string, cc: string, bcc: string, recipients: GroupRecipient[]) {
  const seen = new Set([to, cc, bcc].flatMap(recipientsFromInput).map((item) => item.email.toLowerCase()))
  const added: string[] = []
  for (const recipient of recipients) {
    const email = recipient.email.trim()
    if (!email || seen.has(email.toLowerCase())) continue
    seen.add(email.toLowerCase())
    const name = recipient.name?.trim()
    added.push(name && !/[,;<>\r\n]/.test(name) ? `${name} <${email}>` : email)
  }
  return { value: added.length ? `${to}${to && !/[\n,;]\s*$/.test(to) ? '\n' : ''}${added.join('\n')}` : to, added: added.length }
}

export function groupInputError(name: string, recipients: GroupRecipient[]): string | null {
  if (!name.trim() || name.trim().length > 120 || /[\u0000-\u001f\u007f]/.test(name)) return 'Enter a group name of up to 120 characters without control characters.'
  if (!recipients.length || recipients.length > 100) return 'Add between 1 and 100 recipients.'
  const seen = new Set<string>()
  for (const recipient of recipients) {
    const email = recipient.email.trim().toLowerCase()
    if (email.length > 254 || !/^[^\s@<>(),;:"[\]]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)) return 'Enter a valid email address for each recipient.'
    if (seen.has(email)) return 'Remove duplicate email addresses from the group.'
    if (recipient.name && (recipient.name.trim().length > 120 || /[\u0000-\u001f\u007f]/.test(recipient.name))) return 'Recipient names must be at most 120 characters and contain no control characters.'
    seen.add(email)
  }
  return null
}
