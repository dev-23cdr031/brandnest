import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { audit, allowRequest, db, denied, failure, InputError, json, requireAdmin, sameOrigin, uuidPattern } from '@/lib/corporate-mail/server'

type RouteContext = { params: Promise<{ id: string }> }
const maxFileSize = 10 * 1024 * 1024
const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'text/plain'])
const magic: Record<string, (bytes: Uint8Array) => boolean> = {
  'application/pdf': bytes => new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-',
  'image/jpeg': bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  'image/png': bytes => bytes.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((value, index) => bytes[index] === value),
  'text/plain': bytes => {
    if (bytes.includes(0)) return false
    try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); return true } catch { return false }
  },
}

function safeFilename(value: string) {
  const name = value.split(/[\\/]/).pop()?.replace(/[\u0000-\u001f\u007f]/g, '').trim() || 'attachment'
  return name.slice(0, 200)
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!db) throw new Error('Unavailable')
    if (!await allowRequest(actor.id, request, 'attachment-write', 20)) return denied(429)
    const { id } = await context.params
    if (!uuidPattern.test(id)) throw new InputError()
    const contentLength = Number(request.headers.get('content-length'))
    if (!Number.isFinite(contentLength) || contentLength < 1 || contentLength > maxFileSize + 32768) {
      throw new InputError('Attachment request exceeds size limit')
    }
    const { data: message, error: messageError } = await db.from('corporate_mail_messages')
      .select('id,status').eq('id', id).is('deleted_at', null).maybeSingle()
    if (messageError) throw messageError
    if (!message) return denied(404)
    if (message.status !== 'draft') throw new InputError('Attachments can only be changed on drafts')
    const { count, error: countError } = await db.from('corporate_mail_attachments')
      .select('id', { count: 'exact', head: true }).eq('message_id', id)
    if (countError) throw countError
    if ((count || 0) >= 10) throw new InputError('A message may have at most 10 attachments')
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File) || file.size < 1 || file.size > maxFileSize || !allowedTypes.has(file.type)) {
      throw new InputError('Unsupported attachment type or size')
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!magic[file.type]?.(bytes)) throw new InputError('Attachment content does not match its declared type')
    const name = safeFilename(file.name)
    const path = `${id}/${randomUUID()}`
    const { error: uploadError } = await db.storage.from('corporate-mail-attachments')
      .upload(path, bytes, { contentType: file.type, upsert: false })
    if (uploadError) throw uploadError
    const { data, error } = await db.from('corporate_mail_attachments').insert({
      message_id: id, storage_path: path, file_name: name, mime_type: file.type, file_size: bytes.length, created_by: actor.id,
    }).select('id,message_id,file_name,mime_type,file_size,created_at').single()
    if (error) {
      await db.storage.from('corporate-mail-attachments').remove([path])
      throw error
    }
    await audit(actor.id, 'upload', 'attachment', data.id)
    return json({ attachment: data }, 201)
  } catch (error) { return failure(error) }
}
