import { PDFDocument, StandardFonts } from 'pdf-lib'
import type { PDFFont } from 'pdf-lib'

function assertWinAnsi(font: PDFFont, value: string) {
  try { font.encodeText(value) } catch { throw new Error('unsupported_character') }
}

export async function createLetterPdf(title: string, body: string) {
  const document = await PDFDocument.create()
  document.setTitle(title)
  document.setCreator('Brandnest Corporate Mail Centre')
  const regular = await document.embedFont(StandardFonts.Helvetica)
  const bold = await document.embedFont(StandardFonts.HelveticaBold)
  assertWinAnsi(regular, title)
  assertWinAnsi(regular, body.replace(/[\r\n\t]/g, ' '))

  const pageSize: [number, number] = [612, 792]
  const left = 72
  const right = 72
  const top = 72
  const bottom = 64
  const lineHeight = 16
  const bodySize = 11
  const maxWidth = pageSize[0] - left - right
  let page = document.addPage(pageSize)
  let y = pageSize[1] - top

  const nextPage = () => {
    page = document.addPage(pageSize)
    y = pageSize[1] - top
  }
  const drawLine = (line: string, size = bodySize, font = regular) => {
    if (y < bottom + lineHeight) nextPage()
    if (line) page.drawText(line, { x: left, y, size, font, maxWidth })
    y -= lineHeight
  }

  drawLine(title, 20, bold)
  y -= 18
  for (const paragraph of body.replace(/\r\n?/g, '\n').split('\n')) {
    if (!paragraph.trim()) {
      drawLine('')
      continue
    }
    let line = ''
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word
      if (regular.widthOfTextAtSize(candidate, bodySize) <= maxWidth) {
        line = candidate
        continue
      }
      if (line) drawLine(line)
      line = ''
      let segment = ''
      for (const character of word) {
        const next = segment + character
        if (segment && regular.widthOfTextAtSize(next, bodySize) > maxWidth) {
          drawLine(segment)
          segment = character
        } else segment = next
      }
      line = segment
    }
    if (line) drawLine(line)
    y -= 6
  }
  return document.save()
}
