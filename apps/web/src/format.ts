import { formatDate as fd, formatMoney as fm, formatNumber as fn } from '@coverlog/i18n'
import type { Locale } from '@coverlog/shared'

export const formatDate = (locale: Locale, iso: string | null): string =>
  iso ? fd(locale, iso) : '—'

export const formatMoneyCents = (locale: Locale, cents: number | null, currency: string): string =>
  cents === null ? '—' : fm(locale, currency as never, cents / 100)

export const formatNumber = (locale: Locale, value: number | null): string =>
  value === null ? '—' : fn(locale, value)
