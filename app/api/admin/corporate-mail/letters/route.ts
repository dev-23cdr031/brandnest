import { createLetterPdf } from '@/lib/corporate-mail/pdf-letter'
import { NextRequest } from 'next/server'
import {
  allowRequest, audit, db, denied, failure, InputError, isObject,
  json, readJson, requireAdmin, sameOrigin, uuidPattern,
} from '@/lib/corporate-mail/server'

const maxTitle = 160
const maxBody = 30_000
const maxPdfSize = 5 * 1024 * 1024

function validText(value: unknown, max: number) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'letter-create', 20)) return denied(429)
    const input = await readJson(request, 40_000)
    if (!isObject(input) || typeof input.messageId !== 'string' || !uuidPattern.test(input.messageId) ||
      !validText(input.title, maxTitle) || !validText(input.body, maxBody)) {
      throw new InputError('Provide a draft message, title and body within the supported limits')
    }
    const title = (input.title as string).trim()
    const body = (input.body as string).trim()
    let pdf: Uint8Array
    try { pdf = await createLetterPdf(title, body) }
    catch (error) {
      if (error instanceof Error && error.message === 'unsupported_character') {
        throw new InputError('This PDF font supports Western Latin characters only; remove unsupported characters')
      }
      throw error
    }
    if (pdf.byteLength > maxPdfSize) throw new InputError('Generated PDF exceeds the 5 MB limit')
    const fileName = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100) || 'letter'}.pdf`
    const storagePath = `${input.messageId}/${crypto.randomUUID()}.pdf`
    const { error: uploadError } = await db.storage.from('corporate-mail-attachments').upload(storagePath, pdf, {
      contentType: 'application/pdf', upsert: false,
    })
    if (uploadError) throw uploadError
    const { data: attachmentId, error: attachError } = await db.rpc('corporate_mail_attach_draft_pdf', {
      p_message_id: input.messageId,
      p_storage_path: storagePath,
      p_file_name: fileName,
      p_file_size: pdf.byteLength,
      p_created_by: actor.id,
    })
    if (attachError || typeof attachmentId !== 'string') {
      await db.storage.from('corporate-mail-attachments').remove([storagePath])
      if (attachError) throw attachError
      throw new InputError('PDF can only be attached to a draft with available attachment capacity')
    }
    const { data: attachment, error } = await db.from('corporate_mail_attachments')
      .select('id,message_id,file_name,mime_type,file_size,created_at').eq('id', attachmentId).single()
    if (error) throw error
    await audit(actor.id, 'create_letter_attachment', 'attachment', attachment.id)
    return json({ attachment }, 201)
  } catch (error) { return failure(error) }
}
