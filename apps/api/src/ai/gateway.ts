import {
  type AiServiceRecordDraft,
  aiServiceRecordDraft,
  type WarrantyPlanDraft,
  warrantyPlanDraft,
} from '@coverlog/shared'
import { generateText } from 'ai'
import type { z } from 'zod'
import { env } from '../env.ts'
import { mockServiceRecordDraft, mockWarrantyPlanDraft } from './mock-data.ts'
import { extractPrompt, planPrompt } from './prompts.ts'
import { getModel, modelId } from './provider.ts'
import { zodToJsonSchema } from './zod-to-json.ts'

export interface Usage {
  provider: string
  model: string
  inputTokens: number
  outputTokens: number
  latencyMs: number
}

export interface ExtractResult {
  draft: AiServiceRecordDraft
  usage: Usage
}

export interface PlanExtractResult {
  draft: WarrantyPlanDraft
  usage: Usage
}

export interface AiFile {
  bytes: Buffer
  mediaType: string
}

export interface AiGateway {
  extractServiceRecord(input: { files: AiFile[]; today: string }): Promise<ExtractResult>
  buildPlan(input: {
    files: AiFile[]
    startDate: string
    startMileage: number
    today: string
  }): Promise<PlanExtractResult>
}

const MOCK_USAGE: Usage = {
  provider: 'mock',
  model: 'mock-1',
  inputTokens: 1_200,
  outputTokens: 450,
  latencyMs: 300,
}

export const mockGateway: AiGateway = {
  async extractServiceRecord({ today }) {
    return { draft: mockServiceRecordDraft(today), usage: { ...MOCK_USAGE } }
  },
  async buildPlan({ startDate, startMileage, today }) {
    const draft = mockWarrantyPlanDraft(startDate || today)
    draft.mileage.start = startMileage
    return { draft, usage: { ...MOCK_USAGE } }
  },
}

/** Structured generation with provider-agnostic JSON: schema goes in the
 * prompt, the raw text is parsed here — free models often ignore
 * response_format, so we don't rely on native structured output. */
async function generateStructured<T>(opts: {
  system: string
  prompt: string
  files: AiFile[]
  schema: z.ZodType
}): Promise<{ output: T; usage: Usage }> {
  const started = Date.now()
  const jsonSchema = zodToJsonSchema(opts.schema)
  const result = await generateText({
    model: getModel(),
    system: `${opts.system}\n\nRespond ONLY with a single JSON object conforming to this schema (no markdown, no prose):\n${JSON.stringify(jsonSchema)}`,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: opts.prompt },
          ...opts.files.map((f) => ({
            type: 'file' as const,
            data: f.bytes,
            mediaType: f.mediaType,
          })),
        ],
      },
    ],
  })
  const parsed = opts.schema.parse(parseJsonBlock(result.text))
  return {
    output: parsed as T,
    usage: {
      provider: env.AI_PROVIDER === 'openrouter' ? 'openrouter' : 'anthropic',
      model: modelId(),
      inputTokens: result.usage.inputTokens ?? 0,
      outputTokens: result.usage.outputTokens ?? 0,
      latencyMs: Date.now() - started,
    },
  }
}

/** Extract the first JSON object from a model response, tolerating markdown fences. */
export function parseJsonBlock(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const candidate = fenced?.[1] ?? text
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Model response contained no JSON object')
  }
  return JSON.parse(candidate.slice(start, end + 1))
}

export const anthropicGateway: AiGateway = {
  async extractServiceRecord({ files, today }) {
    const { output, usage } = await generateStructured<AiServiceRecordDraft>({
      system: extractPrompt.system,
      prompt: `${extractPrompt.instructions}\nToday is ${today}.`,
      files,
      schema: aiServiceRecordDraft,
    })
    return { draft: output, usage }
  },
  async buildPlan({ files, startDate, startMileage, today }) {
    const { output, usage } = await generateStructured<WarrantyPlanDraft>({
      system: planPrompt.system,
      prompt: `${planPrompt.instructions}\nToday is ${today}. The plan starts on ${startDate} with the odometer at ${startMileage}.`,
      files,
      schema: warrantyPlanDraft,
    })
    return { draft: output, usage }
  },
}

export function getGateway(): AiGateway {
  return env.AI_PROVIDER === 'mock' ? mockGateway : anthropicGateway
}
