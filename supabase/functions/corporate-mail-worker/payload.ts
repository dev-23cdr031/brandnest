type Recipient = { email: string; name?: string }
type Delivery = {
  id: string
  message_id: string
  idempotency_key: string
  recipient: Recipient & { kind: 'to' } | {
    kind: 'group'
    email: string
  }
}
type Message = {
  id: string
  subject: string
  delivery_mode: 'standard' | 'private_bulk'
  to_recipients: Recipient[]
  cc_recipients: Recipient[]
  bcc_recipients: Recipient[]
  personalization: Array<{ recipientEmail: string; variables: Record<string, string> }>
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!)
}

function interpolate(value: string, variables: Record<string, string>, html: boolean, header = false) {
  return value.replace(/\{\{\s*([a-zA-Z0-9_]{1,64})\s*\}\}/g, (_match, key: string) => {
    const replacement = Object.prototype.hasOwnProperty.call(variables, key) ? variables[key] : ''
    return html ? escapeHtml(replacement) : header ? replacement.replace(/[\u0000-\u001f\u007f]/g, ' ') : replacement
  })
}

function addressList(recipients: Recipient[]) {
  return recipients.map(recipient => recipient.email)
}

export function buildResendPayload(input: {
  message: Message
  delivery: Delivery
  sender: { email: string; name?: string }
  html: string
  text: string
  attachments: Array<{ filename: string; content: string }>
}) {
  const { message, delivery, sender } = input
  let headers: { to: string[]; cc?: string[]; bcc?: string[] }
  let variables: Record<string, string> = {}

  if (message.delivery_mode === 'standard') {
    if (delivery.recipient.kind !== 'group' || message.personalization.length) {
      throw new Error('invalid_standard_delivery')
    }
    headers = {
      to: addressList(message.to_recipients),
      ...(message.cc_recipients.length ? { cc: addressList(message.cc_recipients) } : {}),
      ...(message.bcc_recipients.length ? { bcc: addressList(message.bcc_recipients) } : {}),
    }
  } else if (message.delivery_mode === 'private_bulk') {
    if (delivery.recipient.kind !== 'to' || message.cc_recipients.length || message.bcc_recipients.length ||
      !message.to_recipients.some(recipient => recipient.email.toLowerCase() === delivery.recipient.email.toLowerCase())) {
      throw new Error('invalid_private_bulk_delivery')
    }
    headers = { to: [delivery.recipient.email] }
    variables = message.personalization.find(item =>
      item.recipientEmail.toLowerCase() === delivery.recipient.email.toLowerCase())?.variables || {}
  } else {
    throw new Error('invalid_delivery_mode')
  }

  return {
    from: sender.name ? `${sender.name.replace(/[^a-zA-Z0-9 .&'_-]/g, '').trim()} <${sender.email}>` : sender.email,
    reply_to: 'info@brandnest.in',
    ...headers,
    tags: [
      { name: 'bn_delivery_id', value: delivery.id },
      { name: 'bn_message_id', value: message.id },
    ],
    subject: interpolate(message.subject, variables, false, true),
    html: interpolate(input.html, variables, true),
    text: interpolate(input.text, variables, false),
    ...(input.attachments.length ? { attachments: input.attachments } : {}),
  }
}
