import { type CatalogKey, t as translate } from '@coverlog/i18n'
import type { Locale, Role, Units } from '@coverlog/shared'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { api, apiBaseUrl } from './api.ts'

export interface Me {
  user: { id: string; name: string; email: string }
  dealer: {
    id: string
    name: string
    locale: Locale
    units: Units
    aiEnabled: boolean
    aiMonthlyCostCapCents: number | null
  }
  role: Role
}

interface AppContextValue {
  me: Me | null
  ready: boolean
  setMe: (me: Me | null) => void
  refresh: () => Promise<void>
  locale: Locale
  setLocale: (locale: Locale) => void
  t: (key: CatalogKey, params?: Record<string, string | number>) => string
}

const AppContext = createContext<AppContextValue | null>(null)

const LOCALE_KEY = 'coverlog.locale'

export function AppProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [ready, setReady] = useState(false)
  const [locale, setLocaleState] = useState<Locale>(
    () => (localStorage.getItem(LOCALE_KEY) as Locale) || 'en',
  )

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/me`, { credentials: 'include' })
      if (res.ok) setMe((await res.json()) as Me)
      else setMe(null)
    } catch {
      setMe(null)
    } finally {
      setReady(true)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const setLocale = useCallback((next: Locale) => {
    localStorage.setItem(LOCALE_KEY, next)
    setLocaleState(next)
  }, [])

  const value = useMemo<AppContextValue>(
    () => ({
      me,
      ready,
      setMe,
      refresh,
      locale,
      setLocale,
      t: (key, params) => translate(locale, key, params),
    }),
    [me, ready, locale, setLocale, refresh],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp outside provider')
  return ctx
}

/** Blocks a route until the session is known; redirects to /login. */
export function RequireAuth() {
  const { me, ready } = useApp()
  const location = useLocation()

  if (!ready) return null
  if (!me) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <Outlet />
}

export async function doLogin(email: string, password: string): Promise<void> {
  const res = await fetch(`${apiBaseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ email, password }),
  })
  if (res.status === 401) throw new Error('invalid')
  if (!res.ok) throw new Error('network')
  await res.json()
}

export async function doLogout(): Promise<void> {
  await api.logout()
}
