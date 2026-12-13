import { createApiClient } from '@coverlog/api-client'
import { type CatalogKey, t as translate } from '@coverlog/i18n'
import type { Locale, Role, Units } from '@coverlog/shared'
import * as SecureStore from 'expo-secure-store'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

const TOKEN_KEY = 'coverlog.token'
export const api = createApiClient({
  baseUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000',
  getToken: () => {
    let token: string | null = null
    SecureStore.getItemAsync(TOKEN_KEY)
      .then((v) => (token = v))
      .catch(() => {})
    return token
  },
})

export interface Me {
  user: { id: string; name: string; email: string }
  dealer: { id: string; name: string; locale: Locale; units: Units; aiEnabled: boolean }
  role: Role
}

interface AppState {
  me: Me | null
  setMe: (me: Me | null) => void
  locale: Locale
  setLocale: (l: Locale) => void
  t: (key: CatalogKey, params?: Record<string, string | number>) => string
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const Ctx = createContext<AppState | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [locale, setLocaleState] = useState<Locale>('en')
  const [ready, setReady] = useState(false)

  const login = useCallback(async (email: string, password: string) => {
    const result = await api.login(email, password)
    await SecureStore.setItemAsync(TOKEN_KEY, result.token)
    setMe({
      user: result.user,
      dealer: { id: '', name: '', locale: 'en', units: 'km', aiEnabled: false },
      role: 'TECHNICIAN',
    })
    const res = await api.request<Me>('/api/auth/me')
    setMe(res)
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } finally {
      await SecureStore.deleteItemAsync(TOKEN_KEY)
      setMe(null)
    }
  }, [])

  useEffect(() => {
    ;(async () => {
      const token = await SecureStore.getItemAsync(TOKEN_KEY)
      if (token) {
        try {
          const res = await api.request<Me>('/api/auth/me')
          setMe(res)
        } catch {
          await SecureStore.deleteItemAsync(TOKEN_KEY)
        }
      }
      setReady(true)
    })()
  }, [])

  const setLocale = useCallback((l: Locale) => setLocaleState(l), [])

  const value = useMemo<AppState>(
    () => ({
      me,
      setMe,
      locale,
      setLocale,
      t: (key, params) => translate(locale, key, params),
      login,
      logout,
    }),
    [me, locale, setLocale, login, logout],
  )

  return ready ? <Ctx.Provider value={value}>{children}</Ctx.Provider> : null
}

export function useApp(): AppState {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useApp outside provider')
  return ctx
}
