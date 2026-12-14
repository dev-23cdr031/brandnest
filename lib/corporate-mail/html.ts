import sanitizeHtml from 'sanitize-html'

const emailTags = [
  'address', 'article', 'b', 'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'dd', 'div',
  'dl', 'dt', 'em', 'figcaption', 'figure', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'i', 'li', 'ol', 'p', 'pre', 's', 'small', 'span', 'strong', 'sub', 'sup', 'table', 'a',
  'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul', 'img',
]

const styleRules: Record<string, RegExp[]> = {
  color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\([0-9.,%\s]+\)$/i, /^[a-z]{3,20}$/i],
  'background-color': [/^#[0-9a-f]{3,8}$/i, /^rgba?\([0-9.,%\s]+\)$/i, /^[a-z]{3,20}$/i],
  'font-size': [/^\d{1,3}(px|pt|em|rem|%)$/],
  'font-family': [/^[a-z0-9 ,'"-]{1,100}$/i],
  'font-weight': [/^(normal|bold|[1-9]00)$/],
  'text-align': [/^(left|right|center|justify)$/],
  'text-decoration': [/^(none|underline|line-through)$/],
  'line-height': [/^\d{1,3}(\.\d{1,2})?(px|pt|em|rem|%)?$/],
  margin: [/^[\d. %a-z-]{1,40}$/i],
  padding: [/^[\d. %a-z-]{1,40}$/i],
  border: [/^[\d. #a-z-]{1,80}$/i],
  width: [/^\d{1,4}(px|pt|em|rem|%)$/],
  'max-width': [/^\d{1,4}(px|pt|em|rem|%)$/],
  height: [/^\d{1,4}(px|pt|em|rem|%)$/],
  'border-radius': [/^\d{1,3}(px|%)$/],
}

const commonOptions: sanitizeHtml.IOptions = {
  allowedTags: emailTags,
  allowedAttributes: {
    '*': ['style', 'title', 'align', 'valign', 'width', 'height', 'dir', 'lang', 'role'],
    a: ['href', 'name', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height'],
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan'],
  },
  allowedStyles: { '*': styleRules },
  allowedSchemes: ['https', 'mailto'],
  allowedSchemesByTag: { a: ['https', 'mailto'], img: ['https'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  enforceHtmlBoundary: true,
  transformTags: {
    a: (_tagName, attrs) => {
      const href = attrs.href || ''
      const safeHref = /^https:\/\/[^\s]+$/i.test(href) || /^mailto:[^\s]+$/i.test(href)
      return {
        tagName: 'a',
        attribs: {
          ...(safeHref ? { href } : {}),
          ...(attrs.title ? { title: attrs.title } : {}),
          target: '_blank',
          rel: 'noreferrer noopener',
        },
      }
    },
  },
}

export function sanitizeEmailHtml(input: string) {
  return sanitizeHtml(input, commonOptions)
}

export function sanitizePreviewHtml(input: string) {
  return sanitizeHtml(input, {
    ...commonOptions,
    allowedTags: [...emailTags, 'img'],
    allowedAttributes: { ...commonOptions.allowedAttributes, img: ['alt', 'width', 'height'] },
    transformTags: {
      img: (_tagName, attrs) => ({ tagName: 'img', attribs: { alt: attrs.alt || 'Image preview unavailable', width: attrs.width || '' } }),
      a: (_tagName, attrs) => ({
        tagName: 'a',
        attribs: { title: attrs.title || '', rel: 'noreferrer noopener', target: '_blank' },
      }),
    },
  })
}
