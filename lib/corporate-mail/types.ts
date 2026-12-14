export type MailRecipient = { email: string; name?: string }
export type MessageStatus =
  | 'draft' | 'scheduled' | 'queued' | 'sending' | 'accepted' | 'delivered'
  | 'deferred' | 'bounced' | 'complained' | 'failed' | 'cancelled' | 'unknown'

export type MailTemplate = {
  id: string
  name: string
  subject: string
  html: string
  text_body: string
  sensitive: boolean
  archived: boolean
  created_at: string
  updated_at: string
}

export type SenderIdentity = {
  id: string
  email: string
  name: string
  verified_at: string
  created_at: string
}

export type MailSignature = {
  id: string
  name: string
  html: string
  text_body: string
  created_at: string
  updated_at: string
}

export type MailMessage = {
  id: string
  subject: string
  html: string
  text_body: string
  to_recipients: MailRecipient[]
  cc_recipients: MailRecipient[]
  bcc_recipients: MailRecipient[]
  delivery_mode: 'standard' | 'private_bulk'
  from_identity_id: string | null
  signature_id: string | null
  template_id: string | null
  personalization: Array<{ recipientEmail: string; variables: Record<string, string> }>
  status: MessageStatus
  scheduled_at: string | null
  created_at: string
  updated_at: string
}

export type MailAttachment = {
  id: string
  message_id: string
  file_name: string
  mime_type: string
  file_size: number
  created_at: string
}

export type MailDelivery = {
  id: string
  message_id: string
  recipient: (MailRecipient & { kind: 'to' }) | {
    kind: 'group'
    email: string
    to_count: number
    cc_count: number
    bcc_count: number
  }
  status: MessageStatus
  provider_id: string | null
  attempt_count: number
  accepted_at: string | null
  delivered_at: string | null
  error_code: string | null
  created_at: string
}

export type CursorPage<T> = { items: T[]; nextCursor: string | null }
