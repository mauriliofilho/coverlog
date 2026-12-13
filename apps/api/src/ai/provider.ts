import { createAnthropic } from '@ai-sdk/anthropic'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { env } from '../env.ts'

/**
 * Provider layer: Anthropic by default, OpenRouter (OpenAI-compatible) as an
 * alternative, mock for tests. The model must match the provider.
 */
export const DEFAULT_MODEL_ID = 'claude-sonnet-5-5'
export const OPENROUTER_MODEL = 'google/gemma-4-31b-it:free'

export function getModel() {
  if (env.AI_PROVIDER === 'openrouter') {
    const openrouter = createOpenAICompatible({
      name: 'openrouter',
      baseURL: env.AI_BASE_URL ?? 'https://openrouter.ai/api/v1',
      apiKey: env.AI_API_KEY ?? '',
      headers: { 'HTTP-Referer': 'https://coverlog.local', 'X-Title': 'CoverLog' },
    })
    return openrouter(env.AI_MODEL || OPENROUTER_MODEL)
  }
  const anthropic = createAnthropic({ apiKey: env.AI_API_KEY ?? '' })
  return anthropic(env.AI_MODEL || DEFAULT_MODEL_ID)
}

export function modelId(): string {
  if (env.AI_PROVIDER === 'openrouter') return env.AI_MODEL || OPENROUTER_MODEL
  return env.AI_MODEL || DEFAULT_MODEL_ID
}

/** AI is usable when a key is configured (or the mock provider is selected). */
export function aiConfigured(): boolean {
  return env.AI_PROVIDER === 'mock' || Boolean(env.AI_API_KEY)
}
