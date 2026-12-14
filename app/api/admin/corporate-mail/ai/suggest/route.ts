import { NextRequest } from 'next/server'
import { allowRequest, boundedString, denied, failure, InputError, isObject, json, readJson, requireAdmin, sameOrigin } from '@/lib/corporate-mail/server'

const prompts = {
  professional: 'Create a generic professional email starter with no names, addresses, companies, facts, or personal details.',
  concise: 'Create a generic concise business email starter with no names, addresses, companies, facts, or personal details.',
  friendly: 'Create a generic friendly business email starter with no names, addresses, companies, facts, or personal details.',
  formal: 'Create a generic formal business email starter with no names, addresses, companies, facts, or personal details.',
} as const

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!await allowRequest(actor.id, request, 'ai-suggest', 10)) return denied(429)
    const input = await readJson(request, 1024)
    if (!isObject(input) || Object.keys(input).length !== 1 ||
      typeof input.category !== 'string' || !Object.prototype.hasOwnProperty.call(prompts, input.category)) {
      throw new InputError('Choose a supported writing category')
    }
    const apiKey = process.env.OPENAI_API_KEY
    if (!apiKey) return json({ error: { code: 'ai_unavailable', message: 'AI suggestions are not configured' } }, 503)

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.4,
        max_tokens: 300,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'generic_email_starter',
            strict: true,
            schema: {
              type: 'object',
              properties: { subject: { type: 'string' }, body: { type: 'string' } },
              required: ['subject', 'body'],
              additionalProperties: false,
            },
          },
        },
        messages: [
          { role: 'system', content: 'Return only a generic, non-personalized email starter. Do not invent recipients, facts, promises, or sensitive information.' },
          { role: 'user', content: prompts[input.category as keyof typeof prompts] },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) return json({ error: { code: 'ai_unavailable', message: 'AI suggestions are temporarily unavailable' } }, 503)
    const result = await response.json() as { choices?: Array<{ message?: { content?: string } }> }
    const raw = result.choices?.[0]?.message?.content
    if (!raw) throw new Error('Empty AI response')
    const parsed: unknown = JSON.parse(raw)
    if (!isObject(parsed) || !boundedString(parsed.subject, 200, 1) || !boundedString(parsed.body, 2000, 1)) {
      throw new Error('Invalid AI response')
    }
    return json({ suggestion: { subject: parsed.subject, body: parsed.body } })
  } catch (error) { return failure(error) }
}
