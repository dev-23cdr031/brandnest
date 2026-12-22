import { NextRequest } from 'next/server'
import { allowRequest, denied, InputError, isObject, json, readJson, requireAdmin, sameOrigin } from '@/lib/corporate-mail/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { getCopilotData, type DateRange, validateDateRange } from '@/lib/ai-copilot/analytics'
import { classifyGeminiHttpError, GEMINI_GENERATE_CONTENT_URL, parseGeminiTextResponse } from '@/lib/ai-copilot/provider'
import { answerMatchesSnapshot, buildProviderPrompt, classifyAction, inferAction, inferTimeframe, normalizeQuestion, unavailableQuestionDomain, validateConversationId, type AiAction } from '@/lib/ai-copilot/validation'

const actionLabels: Record<AiAction, string> = {
  overview: 'Operational overview',
  finance: 'Recorded project payments',
  leads: 'Lead intake and CRM records',
  projects: 'Project status counts',
  briefing: 'Daily operational briefing',
}

const allowedRequestFields = new Set(['action', 'message', 'range', 'conversationId'])

class AuditWriteError extends Error {
  constructor(readonly conversationId: string | null) {
    super('AUDIT_WRITE_FAILED')
  }
}

function isMissingHistoryError(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const record = error as Record<string, unknown>
  return /42P01|PGRST205|does not exist|could not find the table/i.test(`${record.code || ''} ${record.message || ''}`)
}

function parseRange(value: string | null): DateRange {
  try {
    return validateDateRange(value === null ? undefined : value)
  } catch {
    throw new InputError('range must be today, thisMonth, 7d, 30d, 90d, or all')
  }
}

function serverError(error: unknown) {
  if (error instanceof AuditWriteError) {
    return json({
      error: { code: 'audit_unavailable', message: 'Copilot audit could not be recorded. Please retry.' },
      ...(error.conversationId ? { conversationId: error.conversationId } : {}),
    }, 503)
  }
  if (error instanceof InputError) {
    return json({ error: { code: 'invalid_request', message: error.message || 'Invalid request' } }, 400)
  }
  if (error instanceof Error && error.message === 'SUPABASE_SERVER_UNAVAILABLE') {
    return json({ error: { code: 'service_unavailable', message: 'Supabase server access is not configured.' } }, 503)
  }
  if (error instanceof Error && error.message === 'INVALID_DATE_RANGE') {
    return json({ error: { code: 'invalid_request', message: 'range must be today, thisMonth, 7d, 30d, 90d, or all' } }, 400)
  }
  if (error instanceof Error && error.message === 'RATE_LIMIT_UNAVAILABLE') {
    return json({ error: { code: 'service_unavailable', message: 'Copilot request protection is unavailable. Please retry shortly.' } }, 503)
  }
  return json({ error: { code: 'service_unavailable', message: 'Verified data could not be loaded. Please retry.' } }, 503)
}

async function requestAllowed(actorId: string, request: NextRequest, action: string, limit: number) {
  try {
    return await allowRequest(actorId, request, action, limit)
  } catch {
    throw new Error('RATE_LIMIT_UNAVAILABLE')
  }
}

export async function recordAudit(
  ownerId: string,
  action: AiAction,
  range: DateRange,
  outcome: string,
  conversationId: string | null,
  extra: Record<string, string | number | boolean> = {},
) {
  if (!supabaseAdmin) throw new AuditWriteError(conversationId)
  try {
    const result = await supabaseAdmin.from('brandnest_ai_audit').insert({
      owner_id: ownerId,
      action: 'copilot_request',
      conversation_id: conversationId,
      metadata: { range, intent: action, outcome, provider: 'gemini', ...extra },
    })
    if (result.error) throw new Error('AUDIT_WRITE_FAILED')
  } catch {
    throw new AuditWriteError(conversationId)
  }
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!supabaseAdmin) return json({ error: { code: 'service_unavailable', message: 'Supabase server access is not configured.' } }, 503)
    if (!await requestAllowed(actor.id, request, 'ai-copilot-read', 60)) {
      return json({ error: { code: 'rate_limited', message: 'Too many copilot requests. Wait a minute and try again.' } }, 429)
    }

    const range = parseRange(request.nextUrl.searchParams.get('range'))
    const dataParam = request.nextUrl.searchParams.get('data')
    if (dataParam && dataParam !== 'overview') throw new InputError('Unsupported data request')
    const rawConversationId = request.nextUrl.searchParams.get('conversationId')
    const conversationId = rawConversationId === null ? null : validateConversationId(rawConversationId)
    if (rawConversationId !== null && !conversationId) throw new InputError('Invalid conversation id')

    let data = null
    if (dataParam === 'overview') data = await getCopilotData(range)

    const conversationsResult = await supabaseAdmin
      .from('brandnest_ai_conversations')
      .select('id,title,created_at,updated_at')
      .eq('owner_id', actor.id)
      .order('updated_at', { ascending: false })
      .limit(12)
    if (conversationsResult.error) {
      if (dataParam === 'overview' && isMissingHistoryError(conversationsResult.error)) {
        return json({
          data,
          conversations: [],
          messages: [],
          historyError: 'Conversation history is unavailable until migration 035 is applied.',
        })
      }
      return json({
        error: {
          code: isMissingHistoryError(conversationsResult.error) ? 'history_not_migrated' : 'history_unavailable',
          message: isMissingHistoryError(conversationsResult.error)
            ? 'Conversation history is unavailable until migration 035 is applied.'
            : 'Conversation history is temporarily unavailable.',
        },
      }, 503)
    }

    let messages: unknown[] = []
    if (conversationId) {
      const conversation = (conversationsResult.data || []).find(item => item.id === conversationId)
      if (!conversation) return denied(404)
      const messageResult = await supabaseAdmin
        .from('brandnest_ai_messages')
        .select('id,role,content,created_at')
        .eq('conversation_id', conversationId)
        .eq('owner_id', actor.id)
        .order('created_at', { ascending: true })
        .limit(100)
      if (messageResult.error) {
        return json({ error: { code: 'history_unavailable', message: 'Conversation history is temporarily unavailable.' } }, 503)
      }
      messages = messageResult.data || []
    }

    return json({ data, conversations: conversationsResult.data || [], messages })
  } catch (error) {
    return serverError(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return denied()
    const actor = await requireAdmin(request)
    if (!actor) return denied(401)
    if (!supabaseAdmin) return json({ error: { code: 'service_unavailable', message: 'Supabase server access is not configured.' } }, 503)
    if (!await requestAllowed(actor.id, request, 'ai-copilot', 20)) {
      return json({ error: { code: 'rate_limited', message: 'Too many copilot requests. Wait a minute and try again.' } }, 429)
    }

    const input = await readJson(request, 8_000)
    if (!isObject(input) || Object.keys(input).some(key => !allowedRequestFields.has(key))) {
      throw new InputError('Invalid request')
    }
    const requestedAction = input.action === undefined ? null : classifyAction(input.action)
    if (input.action !== undefined && !requestedAction) throw new InputError('Unsupported copilot action')

    let question: string | null = null
    if (input.message !== undefined) {
      question = normalizeQuestion(input.message)
      if (!question) throw new InputError('Enter a question of 1 to 500 characters')
    }
    if (!question && !requestedAction) throw new InputError('A question or supported action is required')

    let range: DateRange
    try {
      range = validateDateRange(input.range)
    } catch {
      throw new InputError('range must be today, thisMonth, 7d, 30d, 90d, or all')
    }
    const rawConversationId = input.conversationId
    const conversationId = rawConversationId === undefined ? null : validateConversationId(rawConversationId)
    if (rawConversationId !== undefined && !conversationId) throw new InputError('Invalid conversation id')

    const inferredAction = inferAction(question || '')
    if (requestedAction && question && requestedAction !== inferredAction) {
      throw new InputError('Action does not match the question')
    }
    const action = requestedAction || inferredAction
    const storedQuestion = question || actionLabels[action]
    range = inferTimeframe(question || '') || range

    if (conversationId) {
      const owned = await supabaseAdmin
        .from('brandnest_ai_conversations')
        .select('id')
        .eq('id', conversationId)
        .eq('owner_id', actor.id)
        .maybeSingle()
      if (owned.error) {
        return json({ error: { code: 'history_unavailable', message: 'Conversation access could not be verified. Please retry.' } }, 503)
      }
      if (!owned.data) return denied(404)
    }

    let priorTopics: AiAction[] = []
    if (conversationId) {
      const priorMessages = await supabaseAdmin
        .from('brandnest_ai_messages')
        .select('content')
        .eq('conversation_id', conversationId)
        .eq('owner_id', actor.id)
        .eq('role', 'user')
        .order('created_at', { ascending: false })
        .limit(5)
      if (priorMessages.error) {
        return json({ error: { code: 'history_unavailable', message: 'Conversation context is temporarily unavailable.' } }, 503)
      }
      priorTopics = (priorMessages.data || [])
        .map(item => inferAction(item.content))
        .reverse()
    }
    const unavailableDomain = question ? unavailableQuestionDomain(question, priorTopics) : null

    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!unavailableDomain && !apiKey) {
      await recordAudit(actor.id, action, range, 'configuration_unavailable', conversationId)
      return json({
        error: { code: 'ai_unavailable', message: 'AI is unavailable: GEMINI_API_KEY is not configured on the server.' },
      }, 503)
    }

    const data = await getCopilotData(range)

    let conversationIdForWrite = conversationId
    if (!conversationIdForWrite) {
      const created = await supabaseAdmin
        .from('brandnest_ai_conversations')
        .insert({ owner_id: actor.id, title: actionLabels[action] })
        .select('id')
        .maybeSingle()
      if (created.error) {
        return json({
          error: {
            code: isMissingHistoryError(created.error) ? 'history_not_migrated' : 'history_unavailable',
            message: isMissingHistoryError(created.error)
              ? 'Conversation history is unavailable until migration 035 is applied.'
              : 'Conversation history could not be created.',
          },
        }, 503)
      }
      if (!created.data) return json({ error: { code: 'history_unavailable', message: 'Conversation history could not be created.' } }, 503)
      conversationIdForWrite = created.data.id
    }

    let answer = ''
    let provider = 'gemini'
    if (unavailableDomain) {
      provider = 'none'
      const reason = data.unavailable.find(item => item.domain === unavailableDomain)?.reason
        || 'The verified schema does not contain the requested tracking data.'
      answer = `${unavailableDomain} is unavailable: ${reason}`
    } else {
      const system = [
        'You are Brandnest AI, an internal operations copilot.',
        'Use only the aggregate JSON supplied. Never expose or infer PII, employee or project names, emails, phones, report text, SQL, or secret values. The aggregate contains no entity names.',
        'Never call recorded project payments revenue or infer a currency. amount_due is an all-time total with month semantics and no due timestamp; amount_paid is filtered by paid_date to the selected window. Payment status counts are all-time across all payment records, including pending and undated records; always label them all-time and never imply they are filtered by paid_date. Malformed amount_due counts are all-time; malformed amount_paid counts use the selected paid_date window.',
        'Attendance, employee tasks/performance, expenses, report submissions, lead follow-up/conversion, and team/department performance are unavailable; do not guess. Do not infer deadlines or deduplicated clients.',
        'Every numeric claim must be an exact numeric fact in the supplied aggregate. State the selected reporting window accurately.',
        'If data is unavailable or partial, state that clearly. Do not invent totals or facts.',
        'Keep answers concise and operational.',
      ].join(' ')

      let response: Response
      try {
        response = await fetch(
          GEMINI_GENERATE_CONTENT_URL,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey! },
            cache: 'no-store',
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: system }] },
              contents: [{
                role: 'user',
                parts: [{ text: buildProviderPrompt(question || actionLabels[action], action, data, priorTopics) }],
              }],
              generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
            }),
            signal: AbortSignal.timeout(20_000),
          },
        )
      } catch (error) {
        const category = error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network_error'
        console.warn('[ai-copilot] Gemini provider request failed', { status: null, category })
        await recordAudit(actor.id, action, range, 'provider_error', conversationIdForWrite, { providerErrorCategory: category })
        const message = category === 'timeout'
          ? 'Gemini did not respond in time. Please retry.'
          : 'Brandnest could not reach Gemini. Check the connection and retry.'
        return json({
          error: { code: category === 'timeout' ? 'gemini_timeout' : 'gemini_network_error', message, retryable: true },
          conversationId: conversationIdForWrite,
        }, 502)
      }

      if (!response.ok) {
        const failure = classifyGeminiHttpError(response.status)
        console.warn('[ai-copilot] Gemini provider request failed', {
          status: response.status,
          category: failure.category,
        })
        await recordAudit(actor.id, action, range, 'provider_error', conversationIdForWrite, {
          httpStatus: response.status,
          providerErrorCategory: failure.category,
        })
        return json({
          error: {
            code: failure.code,
            message: failure.message,
            retryable: failure.retryable,
          },
          conversationId: conversationIdForWrite,
        }, failure.responseStatus)
      }

      let result: unknown
      try {
        result = await response.json()
      } catch {
        const category = 'invalid_json_response'
        console.warn('[ai-copilot] Gemini provider response could not be parsed', {
          status: response.status,
          category,
        })
        await recordAudit(actor.id, action, range, 'provider_error', conversationIdForWrite, {
          httpStatus: response.status,
          providerErrorCategory: category,
        })
        return json({
          error: { code: 'gemini_invalid_response', message: 'Gemini returned an unreadable response. Please retry.', retryable: true },
          conversationId: conversationIdForWrite,
        }, 502)
      }

      const parsed = parseGeminiTextResponse(result)
      answer = parsed.text
      if (!answer) {
        const category = parsed.emptyCategory || 'empty_response'
        console.warn('[ai-copilot] Gemini provider returned no text', {
          status: response.status,
          category,
        })
        await recordAudit(actor.id, action, range, 'provider_error', conversationIdForWrite, {
          httpStatus: response.status,
          providerErrorCategory: category,
        })
        const message = category === 'prompt_blocked'
          ? 'Gemini could not answer this request. Rephrase it and try again.'
          : category === 'max_tokens'
            ? 'Gemini did not return a complete answer. Try a shorter question.'
            : 'Gemini returned an empty response. Please retry.'
        return json({
          error: { code: 'gemini_empty_response', message, retryable: true },
          conversationId: conversationIdForWrite,
        }, 502)
      }
      answer = answer.slice(0, 8000)
      if (!answerMatchesSnapshot(answer, data, range)) {
        await recordAudit(actor.id, action, range, 'answer_verification_failed', conversationIdForWrite)
        return json({
          error: { code: 'answer_verification_failed', message: 'The answer could not be verified against the selected reporting data. Please retry.', retryable: true },
          conversationId: conversationIdForWrite,
        }, 502)
      }
    }

    const userSave = await supabaseAdmin.from('brandnest_ai_messages').insert({
      conversation_id: conversationIdForWrite,
      owner_id: actor.id,
      role: 'user',
      content: storedQuestion,
    })
    if (userSave.error) {
      await recordAudit(actor.id, action, range, 'history_error', conversationIdForWrite)
      return json({ error: { code: 'history_unavailable', message: 'The response was generated but could not be saved to history.' } }, 503)
    }

    const assistantSave = await supabaseAdmin.from('brandnest_ai_messages').insert({
      conversation_id: conversationIdForWrite,
      owner_id: actor.id,
      role: 'assistant',
      content: answer.slice(0, 8000),
    })
    if (assistantSave.error) {
      await recordAudit(actor.id, action, range, 'history_error', conversationIdForWrite)
      return json({ error: { code: 'history_unavailable', message: 'The response was generated but history could not be completed.' } }, 503)
    }

    const metadataUpdate = await supabaseAdmin
      .from('brandnest_ai_conversations')
      .update({ updated_at: new Date().toISOString(), title: actionLabels[action] })
      .eq('id', conversationIdForWrite)
      .eq('owner_id', actor.id)
      .select('id')
      .maybeSingle()
    if (metadataUpdate.error || !metadataUpdate.data) {
      await recordAudit(actor.id, action, range, 'history_error', conversationIdForWrite, { stage: 'conversation_metadata_update' })
      return json({
        error: { code: 'history_unavailable', message: 'The response was saved, but conversation metadata could not be updated.' },
        conversationId: conversationIdForWrite,
      }, 503)
    }

    await recordAudit(actor.id, action, range, 'success', conversationIdForWrite, { provider })
    return json({ answer, conversationId: conversationIdForWrite, data })
  } catch (error) {
    return serverError(error)
  }
}
