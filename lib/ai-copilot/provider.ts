export const GEMINI_MODEL = 'gemini-3-flash-preview'

export const GEMINI_GENERATE_CONTENT_URL =
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`

export type GeminiProviderFailure = {
  category: string
  code: string
  message: string
  retryable: boolean
  responseStatus: 502 | 503
}

export function classifyGeminiHttpError(status: number): GeminiProviderFailure {
  if (status === 400) {
    return {
      category: 'invalid_request',
      code: 'gemini_invalid_request',
      message: 'Gemini rejected the request. The Copilot request configuration may need review.',
      retryable: false,
      responseStatus: 502,
    }
  }
  if (status === 401 || status === 403) {
    return {
      category: 'authentication_or_permission',
      code: 'gemini_authentication_error',
      message: 'Gemini authentication failed. Verify the server-side API key and API access.',
      retryable: false,
      responseStatus: 502,
    }
  }
  if (status === 404) {
    return {
      category: 'model_or_endpoint_unavailable',
      code: 'gemini_model_unavailable',
      message: 'The configured Gemini model or endpoint is unavailable. Check the server-side model configuration.',
      retryable: false,
      responseStatus: 502,
    }
  }
  if (status === 429) {
    return {
      category: 'rate_limit_or_quota',
      code: 'gemini_rate_limited',
      message: 'Gemini rate limit or quota reached. Wait briefly and try again, or check the API quota.',
      retryable: true,
      responseStatus: 503,
    }
  }
  if (status === 500 || status === 503) {
    return {
      category: 'provider_unavailable',
      code: 'gemini_unavailable',
      message: 'Gemini is temporarily unavailable. Please retry shortly.',
      retryable: true,
      responseStatus: 503,
    }
  }
  return {
    category: 'provider_error',
    code: 'gemini_provider_error',
    message: `Gemini request failed with HTTP ${status}. Please retry or contact an administrator.`,
    retryable: true,
    responseStatus: 502,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export function parseGeminiTextResponse(value: unknown): {
  text: string
  emptyCategory: 'prompt_blocked' | 'max_tokens' | 'empty_response' | null
} {
  if (!isRecord(value)) return { text: '', emptyCategory: 'empty_response' }

  const candidates = Array.isArray(value.candidates) ? value.candidates : []
  const candidate = isRecord(candidates[0]) ? candidates[0] : null
  const content = candidate && isRecord(candidate.content) ? candidate.content : null
  const parts = content && Array.isArray(content.parts) ? content.parts : []
  const text = parts
    .map(part => isRecord(part) && typeof part.text === 'string' ? part.text : '')
    .join('')
    .trim()

  if (text) return { text, emptyCategory: null }

  const promptFeedback = isRecord(value.promptFeedback) ? value.promptFeedback : null
  if (promptFeedback && typeof promptFeedback.blockReason === 'string') {
    return { text: '', emptyCategory: 'prompt_blocked' }
  }
  if (candidate?.finishReason === 'MAX_TOKENS') {
    return { text: '', emptyCategory: 'max_tokens' }
  }
  return { text: '', emptyCategory: 'empty_response' }
}
