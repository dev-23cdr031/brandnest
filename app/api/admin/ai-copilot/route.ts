import { NextRequest } from 'next/server'
import { allowRequest, denied, InputError, isObject, json, readJson, requireAdmin, sameOrigin } from '@/lib/corporate-mail/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { getCopilotData, type CopilotData, type DateRange, validateDateRange } from '@/lib/ai-copilot/analytics'
import { classifyGeminiHttpError, GEMINI_GENERATE_CONTENT_URL, parseGeminiTextResponse } from '@/lib/ai-copilot/provider'
import { buildProviderPrompt, classifyAction, inferAction, inferTimeframe, normalizeQuestion, unavailableQuestionDomain, validateConversationId, verifyAnswerAgainstSnapshot, type AiAction } from '@/lib/ai-copilot/validation'

const actionLabels: Record<AiAction, string> = {
  overview: 'Operational overview',
  finance: 'Recorded project payments',
  leads: 'Lead intake and CRM records',
  projects: 'Project status counts',
  briefing: 'Daily operational briefing',
}

const allowedRequestFields = new Set(['action', 'message', 'range', 'conversationId'])

function aggregateAvailability(data: CopilotData) {
  const status = (value: string | undefined) => value === 'verified' || value === 'partial' ? value : 'unavailable'
  return {
    payments: status(data.finance?.status),
    leadIntake: status(data.leadIntake?.status),
    crm: status(data.crm?.status),
    projects: status(data.projects?.status),
    orders: status(data.orders?.status),
  }
}

function dateRangeLabel(range: DateRange) {
  const labels: Record<DateRange, string> = {
    today: 'today',
    thisMonth: 'this month',
    '7d': 'the last 7 days',
    '30d': 'the last 30 days',
    '90d': 'the last 90 days',
    all: 'all available records',
  }
  return labels[range]
}

function verificationFailureMessage(
  reason: string,
  question: string,
  availability: ReturnType<typeof aggregateAvailability>,
  range: DateRange,
) {
  const text = question.toLowerCase()
  const rangeLabel = dateRangeLabel(range)
  const selectedSources: Array<[keyof typeof availability, string]> = /\border(?:s)?\b/.test(text)
    ? [['orders', 'order']]
    : /\b(?:lead|leads)\b/.test(text) && /\b(?:receiv(?:e|ed)|intake|submission)s?\b/.test(text)
      ? [['leadIntake', 'lead intake']]
      : /\b(?:crm|clients?)\b/.test(text)
        ? [['crm', 'CRM']]
        : /\b(?:lead|leads)\b/.test(text)
          ? [['leadIntake', 'lead intake'], ['crm', 'CRM']]
          : /\b(?:payment|payments|amount[_ ]due|amount[_ ]paid|finance|revenue|income|collected)\b/.test(text)
            ? [['payments', 'payment']]
            : /\bprojects?\b/.test(text)
              ? [['projects', 'project']]
              : Object.entries(availability) as Array<[keyof typeof availability, string]>
  const unavailable = selectedSources
    .filter(([key]) => availability[key] === 'unavailable')
    .map(([, label]) => label)
  if (reason === 'unavailable_aggregate' && unavailable.length) {
    return `I couldn't verify this answer because ${unavailable.join(' and ')} data is unavailable for ${rangeLabel}.`
  }
  if (reason === 'unavailable_aggregate') {
    return `I couldn't verify this answer because the required aggregate data is unavailable for ${rangeLabel}.`
  }
  if (reason === 'partial_aggregate_not_disclosed') {
    return `Some aggregate data for ${rangeLabel} is partial; the answer must disclose its incomplete coverage.`
  }
  if (reason === 'unsupported_currency') {
    return 'Currency is not recorded for these project payments, so currency-labelled amounts cannot be verified.'
  }
  if (reason === 'invalid_due_period') {
    return 'Recorded amount due has no due-date tracking and can only be reported as an all-time amount.'
  }
  if (reason === 'unsupported_order_revenue') {
    return 'Order records contain counts only; order prices are not verified revenue.'
  }
  if (reason === 'unsupported_metric_value') {
    return 'The recorded amount_due and amount_paid figures must match their respective totals; amount due is all-time and amount paid uses the selected period.'
  }
  if (reason === 'wrong_reporting_period' || reason === 'unsupported_reporting_period') {
    return `The answer referred to a reporting period that does not match ${rangeLabel}.`
  }
  if (reason === 'unsupported_date') {
    return 'The answer included a date that is not verified for the selected reporting window.'
  }
  if (reason === 'unsupported_entity_name') {
    return 'The answer included names that are not available in the verified aggregate data.'
  }
  const sources = selectedSources.map(([, label]) => label).join(' and ')
  return `A figure in the answer did not match the verified ${sources} aggregates for ${rangeLabel}. Please retry.`
}

function formatAggregateCount(label: string, source: { status: string }, count: number | null, range: DateRange) {
  if (source.status === 'unavailable' || count === null) return `${label} is unavailable for ${dateRangeLabel(range)}.`
  const qualifier = source.status === 'partial' ? 'At least ' : ''
  const coverage = source.status === 'partial' ? ' Coverage is partial.' : ''
  return `${label}: ${qualifier}${count.toLocaleString('en-US')}.${coverage}`
}

function formatStatusCounts(statuses: Record<string, number>) {
  return Object.entries(statuses)
    .filter(([, count]) => Number.isFinite(count))
    .map(([status, count]) => `${status}: ${count.toLocaleString('en-US')}`)
    .join(', ')
}

function buildVerifiedFallback(action: AiAction, data: CopilotData, range: DateRange) {
  const paymentData = data.finance.status === 'unavailable'
    ? 'Recorded project payment data is unavailable.'
    : [
        `Recorded project payments: amount_due is ${data.finance.totalDue === null ? 'unavailable' : `${data.finance.totalDue.toLocaleString('en-US', { maximumFractionDigits: 2 })} all-time`}`,
        `amount_paid is ${data.finance.totalPaid === null ? 'unavailable' : `${data.finance.totalPaid.toLocaleString('en-US', { maximumFractionDigits: 2 })} for ${dateRangeLabel(range)}`}`,
        'Currency is not recorded; these figures are not company revenue.',
        data.finance.status === 'partial' ? 'Payment coverage is partial.' : '',
      ].filter(Boolean).join('; ') + '.'
  const leadData = formatAggregateCount('Lead intake submissions', data.leadIntake, data.leadIntake.count, range)
  const crmData = formatAggregateCount('Separate CRM records', data.crm, data.crm.recordCount, range)
  const orderData = formatAggregateCount('Orders', data.orders, data.orders.count, range)
  const projectStatuses = data.projects.status === 'unavailable'
    ? 'Current project status counts are unavailable.'
    : `Current project status counts (not historical): ${formatStatusCounts(data.projects.statuses) || 'none recorded'}.`

  if (action === 'finance') return `${paymentData} Reporting window: ${dateRangeLabel(range)}.`
  if (action === 'leads') return `${leadData} ${crmData} CRM records are separate and are not linked to lead submissions.`
  if (action === 'projects') return projectStatuses
  return [
    `Verified operational overview for ${dateRangeLabel(range)}.`,
    leadData,
    crmData,
    orderData,
    projectStatuses,
    paymentData.replace(/\.$/, ''),
    'Attendance, employee task/performance, expenses, report submission tracking, lead follow-up/conversion, deadlines, and team/department performance are unavailable in verified records.',
  ].join(' ')
}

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
    if (!unavailableDomain && action !== 'projects' && !apiKey) {
      await recordAudit(actor.id, action, range, 'configuration_unavailable', conversationId)
      return json({
        error: { code: 'ai_unavailable', message: 'AI is unavailable: GEMINI_API_KEY is not configured on the server.' },
      }, 503)
    }

    const data = await getCopilotData(range)
    const availability = aggregateAvailability(data)
    console.info('[ai-copilot] aggregate data loaded', { action, range, availability })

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
    let verificationFallbackReason: string | null = null
    if (unavailableDomain) {
      provider = 'none'
      const reason = data.unavailable.find(item => item.domain === unavailableDomain)?.reason
        || 'The verified schema does not contain the requested tracking data.'
      answer = `${unavailableDomain} is unavailable: ${reason}`
    } else if (action === 'projects') {
      answer = buildVerifiedFallback(action, data, range)
      const verification = verifyAnswerAgainstSnapshot(answer, data, range, question || actionLabels[action])
      if (!verification.valid) {
        console.warn('[ai-copilot] project aggregate verification failed', {
          action,
          range,
          aggregateAvailability: availability,
          reason: verification.reason,
        })
        await recordAudit(actor.id, action, range, 'answer_verification_failed', conversationIdForWrite, {
          providerErrorCategory: verification.reason,
        })
        return json({
          error: {
            code: 'answer_verification_failed',
            message: verificationFailureMessage(verification.reason, question || actionLabels[action], availability, range),
            retryable: true,
          },
          conversationId: conversationIdForWrite,
        }, 502)
      }
      provider = 'verified_aggregate'
      console.info('[ai-copilot] returned verified project status aggregate', { action, range })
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
                parts: [{ text: buildProviderPrompt(question || actionLabels[action], action, data, priorTopics, range) }],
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

      console.info('[ai-copilot] Gemini HTTP response received', { action, range, status: response.status })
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
        console.warn('[ai-copilot] Gemini response parsing failed', {
          action,
          range,
          status: response.status,
          outcome: category,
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
      console.info('[ai-copilot] Gemini response parsed', {
        action,
        range,
        status: response.status,
        outcome: answer ? 'text' : parsed.emptyCategory || 'empty_response',
      })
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
      const verification = verifyAnswerAgainstSnapshot(answer, data, range, question || actionLabels[action])
      if (!verification.valid) {
        console.warn('[ai-copilot] answer verification failed', {
          action,
          range,
          aggregateAvailability: availability,
          reason: verification.reason,
        })
        const fallback = buildVerifiedFallback(action, data, range)
        const fallbackVerification = verifyAnswerAgainstSnapshot(fallback, data, range, question || actionLabels[action])
        if (!fallbackVerification.valid) {
          console.warn('[ai-copilot] verified fallback failed validation', {
            action,
            range,
            aggregateAvailability: availability,
            reason: fallbackVerification.reason,
          })
          await recordAudit(actor.id, action, range, 'answer_verification_failed', conversationIdForWrite, {
            providerErrorCategory: fallbackVerification.reason,
          })
          return json({
            error: {
              code: 'answer_verification_failed',
              message: verificationFailureMessage(fallbackVerification.reason, question || actionLabels[action], availability, range),
              retryable: true,
            },
            conversationId: conversationIdForWrite,
          }, 502)
        }
        answer = fallback
        provider = 'verified_fallback'
        verificationFallbackReason = verification.reason
        console.info('[ai-copilot] returned verified aggregate fallback', {
          action,
          range,
          originalFailure: verification.reason,
        })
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

    await recordAudit(actor.id, action, range, 'success', conversationIdForWrite, {
      provider,
      ...(verificationFallbackReason ? { verificationFallbackReason } : {}),
    })
    return json({ answer, conversationId: conversationIdForWrite, data })
  } catch (error) {
    return serverError(error)
  }
}
