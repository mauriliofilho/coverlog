import { describe, expect, it } from 'vitest'
import { en } from '../src/en.ts'
import { t } from '../src/index.ts'
import { ptBr } from '../src/pt-BR.ts'

const PLACEHOLDER = /\{(\w+)\}/g

function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => {
    const value = m.at(1)
    if (value === undefined) throw new Error('unreachable')
    return value
  })
}

describe('catalog parity', () => {
  it('pt-BR has exactly the same keys as en', () => {
    expect(Object.keys(ptBr).sort()).toEqual(Object.keys(en).sort())
  })

  it('both catalogs have no empty strings', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value.length, `en:${key}`).toBeGreaterThan(0)
    }
    for (const [key, value] of Object.entries(ptBr)) {
      expect(value.length, `pt-BR:${key}`).toBeGreaterThan(0)
    }
  })

  it('placeholders match between languages', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(new Set(placeholders(ptBr[key])), `pt-BR:${key}`).toEqual(
        new Set(placeholders(en[key])),
      )
    }
  })
})

describe('t()', () => {
  it('translates and interpolates', () => {
    expect(t('en', 'dashboard.dueIn', { date: 'Dec 20' })).toBe('Due Dec 20')
    expect(t('pt-BR', 'dashboard.dueIn', { date: '20 dez' })).toBe('Vence em 20 dez')
  })

  it('falls back to English for an unknown pt key', () => {
    const fake = 'plans.nonexistent.key' as unknown as Parameters<typeof t>[1]
    expect(t('pt-BR', fake)).toBe(t('en', fake))
  })
})
