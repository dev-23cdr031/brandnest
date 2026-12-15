import { NextRequest } from 'next/server'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { allowRequest, boundedString, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin } from '@/lib/corporate-mail/server'
import { sanitizePreviewHtml } from '@/lib/corporate-mail/html'
import { brandnestLogoUrl } from '@/lib/corporate-mail/brandnest-template'

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!await allowRequest(actor.id, request, 'preview', 60)) return denied(429)
    const input = await readJson(request, 100000)
    if (!isObject(input) || !boundedString(input.html, 90000)) throw new InputError()
    const logo = input.html.includes(brandnestLogoUrl)
      ? `data:image/png;base64,${(await readFile(join(process.cwd(), 'public', 'corporate-mail-logo.png'))).toString('base64')}`
      : undefined
    return json({ html: sanitizePreviewHtml(input.html, logo) })
  } catch (error) { return failure(error) }
}
