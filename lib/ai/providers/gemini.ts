/**
 * Google Gemini direct provider via the official `@google/genai` SDK.
 *
 * Activated when `AI_PROVIDER=gemini`, or automatically when a Gemini API key
 * is configured without `OPENROUTER_API_KEY`.
 */

import { GoogleGenAI, type Content } from '@google/genai'
import type {
  AIProvider,
  ChatMessage,
  CompletionResponse,
  ProviderRequestConfig,
} from '../provider'
import { resolveGeminiModel } from '../models'

const DEFAULT_TIMEOUT_MS = 45_000
const FALLBACK_MODEL = 'gemini-3.5-flash-lite'

export function getGeminiApiKey(): string | undefined {
  const key =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GEMNI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim()
  return key || undefined
}

let cachedClient: GoogleGenAI | undefined
let cachedKey: string | undefined

function getClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey()
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set. Add it to your .env file.')
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey })
    cachedKey = apiKey
  }
  return cachedClient
}

function toGeminiContents(messages: ChatMessage[]): {
  systemInstruction?: string
  contents: Content[]
} {
  const systemParts: string[] = []
  const contents: Content[] = []

  for (const msg of messages) {
    const text = msg.content?.trim()
    if (!text) continue
    if (msg.role === 'system') {
      systemParts.push(text)
    } else {
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      })
    }
  }

  // Gemini generateContent requires at least one non-system content item.
  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: 'Hello' }] })
  }

  return {
    ...(systemParts.length > 0 && { systemInstruction: systemParts.join('\n\n') }),
    contents,
  }
}

export function normalizeGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err)
  const lower = raw.toLowerCase()

  if (err instanceof Error && err.name === 'AbortError') {
    return new Error('Request cancelled or timed out.')
  }
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied') ||
    lower.includes('401')
  ) {
    return new Error('Invalid or unauthorized Gemini API key. Please check GEMINI_API_KEY.')
  }
  if (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('429')
  ) {
    return new Error('Gemini API rate limit or quota exceeded. Please try again shortly.')
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
    return new Error('Gemini service is temporarily busy. Please try again in a moment.')
  }
  if (lower.includes('fetch failed') || lower.includes('network') || lower.includes('econn')) {
    return new Error('Network error reaching Google Gemini API. Please try again.')
  }
  // Never echo potential keys or verbose raw JSON payloads to the UI.
  if (raw.startsWith('{') || raw.includes('"error"')) {
    return new Error('Gemini API returned an error. Please try again.')
  }
  return err instanceof Error ? err : new Error(raw)
}

function isTransientUnavailable(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase()
  return msg.includes('503') || msg.includes('unavailable') || msg.includes('high demand')
}

function linkAbortSignals(
  timeoutMs: number,
  external?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('Gemini request timed out')), timeoutMs)
  const onAbort = () => controller.abort(external?.reason)
  if (external) {
    if (external.aborted) {
      controller.abort(external.reason)
    } else {
      external.addEventListener('abort', onAbort, { once: true })
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer)
      external?.removeEventListener('abort', onAbort)
    },
  }
}

async function complete(
  messages: ChatMessage[],
  config: ProviderRequestConfig = {}
): Promise<CompletionResponse> {
  const ai = getClient()
  const model = resolveGeminiModel(config.model)
  const { systemInstruction, contents } = toGeminiContents(messages)
  const { signal, cleanup } = linkAbortSignals(DEFAULT_TIMEOUT_MS, config.signal)

  const runWithModel = async (targetModel: string) => {
    const response = await ai.models.generateContent({
      model: targetModel,
      contents,
      config: {
        ...(systemInstruction && { systemInstruction }),
        maxOutputTokens: config.maxTokens || 4096,
        temperature: config.temperature ?? 0.7,
        abortSignal: signal,
      },
    })
    return {
      content: response.text || '',
      usage: {
        promptTokens: response.usageMetadata?.promptTokenCount || 0,
        completionTokens: response.usageMetadata?.candidatesTokenCount || 0,
        totalTokens: response.usageMetadata?.totalTokenCount || 0,
      },
      model: response.modelVersion || targetModel,
    }
  }

  try {
    try {
      return await runWithModel(model)
    } catch (err) {
      if (isTransientUnavailable(err) && model !== FALLBACK_MODEL && !signal.aborted) {
        return await runWithModel(FALLBACK_MODEL)
      }
      throw err
    }
  } catch (err) {
    throw normalizeGeminiError(err)
  } finally {
    cleanup()
  }
}

async function streamResponse(
  messages: ChatMessage[],
  config: ProviderRequestConfig = {}
): Promise<Response> {
  const ai = getClient()
  const model = resolveGeminiModel(config.model)
  const { systemInstruction, contents } = toGeminiContents(messages)
  const { signal, cleanup } = linkAbortSignals(DEFAULT_TIMEOUT_MS, config.signal)

  const openStream = async (targetModel: string) =>
    ai.models.generateContentStream({
      model: targetModel,
      contents,
      config: {
        ...(systemInstruction && { systemInstruction }),
        maxOutputTokens: config.maxTokens || 4096,
        temperature: config.temperature ?? 0.7,
        abortSignal: signal,
      },
    })

  let responseStream: Awaited<ReturnType<typeof openStream>>
  try {
    try {
      responseStream = await openStream(model)
    } catch (err) {
      if (isTransientUnavailable(err) && model !== FALLBACK_MODEL && !signal.aborted) {
        responseStream = await openStream(FALLBACK_MODEL)
      } else {
        throw err
      }
    }
  } catch (err) {
    cleanup()
    throw normalizeGeminiError(err)
  }

  const encoder = new TextEncoder()
  const output = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of responseStream) {
          if (signal.aborted) break
          const text = chunk.text
          if (text) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`))
          }
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`))
      } catch (err) {
        if (!signal.aborted) {
          const safe = normalizeGeminiError(err)
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: safe.message })}\n\n`))
        }
      } finally {
        cleanup()
        controller.close()
      }
    },
    cancel() {
      cleanup()
    },
  })

  return new Response(output, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
}

export const geminiProvider: AIProvider = { complete, streamResponse }
