import { NextRequest, NextResponse } from 'next/server'
import { audit, allowRequest, db, denied, failure, InputError, json, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'

type RouteContext = { params: Promise<{ id: string; attachmentId: string }> }

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'attachment-read', 60)) return denied(429)
    const { id, attachmentId } = await context.params
    if (!uuidPattern.test(id) || !uuidPattern.test(attachmentId)) throw new InputError()
    const { data: message, error: messageError } = await db.from('corporate_mail_messages')
      .select('id').eq('id', id).is('deleted_at', null).maybeSingle()
    if (messageError) throw messageError
    if (!message) return denied(404)
    const { data, error } = await db.from('corporate_mail_attachments').select('storage_path')
      .eq('id', attachmentId).eq('message_id', id).maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    const { data: attachment, error: metadataError } = await db.from('corporate_mail_attachments')
      .select('file_name,mime_type').eq('id', attachmentId).single()
    if (metadataError) throw metadataError
    const { data: blob, error: downloadError } = await db.storage.from('corporate-mail-attachments').download(data.storage_path)
    if (downloadError || !blob) throw downloadError || new Error('Storage unavailable')
    return new NextResponse(await blob.arrayBuffer(), {
      headers: {
        'Content-Type': attachment.mime_type,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(attachment.file_name)}`,
        'Content-Length': String(blob.size),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) { return failure(error) }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'attachment-write', 20)) return denied(429)
    const { id, attachmentId } = await context.params
    if (!uuidPattern.test(id) || !uuidPattern.test(attachmentId)) throw new InputError()
    const { data: message, error: messageError } = await db.from('corporate_mail_messages')
      .select('status').eq('id', id).maybeSingle()
    if (messageError) throw messageError
    if (!message) return denied(404)
    if (message.status !== 'draft') throw new InputError('Attachments can only be changed on drafts')
    const { data, error } = await db.from('corporate_mail_attachments').select('id,storage_path')
      .eq('id', attachmentId).eq('message_id', id).maybeSingle()
    if (error) throw error
    if (!data) return denied(404)
    const { error: removeError } = await db.storage.from('corporate-mail-attachments').remove([data.storage_path])
    if (removeError) throw removeError
    const { error: deleteError } = await db.from('corporate_mail_attachments').delete().eq('id', attachmentId)
    if (deleteError) throw deleteError
    await audit(actor.id, 'delete', 'attachment', attachmentId)
    return json({ deleted: true })
  } catch (error) { return failure(error) }
}
