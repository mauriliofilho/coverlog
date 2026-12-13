import type { Currency, Locale, Units } from '@coverlog/shared'
import { type CatalogKey, en } from './en.ts'
import { ptBr } from './pt-BR.ts'

export type { CatalogKey, CatalogShape } from './en.ts'

const CATALOGS = { en, 'pt-BR': ptBr } as const

const INTL_TAG: Record<Locale, string> = { en: 'en-US', 'pt-BR': 'pt-BR' }

export interface TranslateParams {
  [key: string]: string | number
}

/** Translate a key with optional {placeholder} parameters. Falls back to English. */
export function t(locale: Locale, key: CatalogKey, params?: TranslateParams): string {
  let text: string = CATALOGS[locale]?.[key] ?? en[key]
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{${name}}`, String(value))
    }
  }
  return text
}

// ── Formatters (Intl-based, locale + dealer settings aware) ─────────────────

export function formatDate(locale: Locale, iso: string): string {
  return new Intl.DateTimeFormat(INTL_TAG[locale], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`))
}

export function formatNumber(locale: Locale, value: number): string {
  return new Intl.NumberFormat(INTL_TAG[locale]).format(value)
}

export function formatMoney(locale: Locale, currency: Currency, value: number): string {
  return new Intl.NumberFormat(INTL_TAG[locale], {
    style: 'currency',
    currency,
  }).format(value)
}

/** Mileage in the dealer's unit system, localized. */
export function formatMileage(locale: Locale, units: Units, value: number): string {
  return `${formatNumber(locale, value)} ${units}`
}

export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`
}
