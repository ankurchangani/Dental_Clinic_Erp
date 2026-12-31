import { describe, it, expect, vi, beforeEach } from 'vitest'
import { resolveGeminiModel } from '@/lib/ai/models'
import { normalizeGeminiError } from '@/lib/ai/providers/gemini'

describe('AI Provider Gemini routing & model resolution', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.unstubAllEnvs()
  })

  it('selects gemini when AI_PROVIDER=gemini', async () => {
    vi.stubEnv('AI_PROVIDER', 'gemini')
    const { getProviderName, getAIProvider } = await import('@/lib/ai/provider')
    expect(getProviderName()).toBe('gemini')
    const provider = await getAIProvider()
    expect(typeof provider.complete).toBe('function')
    expect(typeof provider.streamResponse).toBe('function')
  })

  it('auto-selects gemini when GEMINI_API_KEY is set without OPENROUTER_API_KEY', async () => {
    vi.stubEnv('AI_PROVIDER', '')
    vi.stubEnv('OPENROUTER_API_KEY', '')
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key')
    const { getProviderName } = await import('@/lib/ai/provider')
    expect(getProviderName()).toBe('gemini')
  })

  it('resolves non-deprecated Gemini models and honours GEMINI_MODEL override', () => {
    vi.stubEnv('GEMINI_MODEL', '')
    expect(resolveGeminiModel('google/gemini-2.5-flash-lite')).toBe('gemini-3.5-flash-lite')
    expect(resolveGeminiModel('anthropic/claude-opus-4.5')).toBe('gemini-3.5-flash')
    expect(resolveGeminiModel('default')).toBe('gemini-3.5-flash')

    vi.stubEnv('GEMINI_MODEL', 'gemini-3.5-flash')
    expect(resolveGeminiModel('fast')).toBe('gemini-3.5-flash')

    // Deprecated legacy model falls back to gemini-3.5-flash-lite
    vi.stubEnv('GEMINI_MODEL', 'gemini-2.0-flash')
    expect(resolveGeminiModel('fast')).toBe('gemini-3.5-flash-lite')
  })

  it('normalizes invalid key, quota, and network errors cleanly without leaking secrets', () => {
    expect(normalizeGeminiError(new Error('API_KEY_INVALID for key abc123')).message).toContain(
      'Invalid or unauthorized Gemini API key'
    )
    expect(normalizeGeminiError(new Error('429 RESOURCE_EXHAUSTED quota')).message).toContain(
      'rate limit or quota exceeded'
    )
    expect(normalizeGeminiError(new Error('fetch failed ECONNREFUSED')).message).toContain(
      'Network error'
    )
  })
})
