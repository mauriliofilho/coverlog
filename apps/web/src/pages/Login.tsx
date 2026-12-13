import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { Button, Field, inputClass } from '../components/ui.tsx'
import { doLogin, useApp } from '../state.tsx'

export function LoginPage() {
  const { t, me, refresh } = useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (me) {
    const from = (location.state as { from?: string } | null)?.from ?? '/'
    return <Navigate to={from} replace />
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await doLogin(email, password)
      queryClient.clear()
      await refresh()
      const from = (location.state as { from?: string } | null)?.from ?? '/'
      navigate(from, { replace: true })
    } catch {
      setError(t('auth.invalid'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full items-center justify-center bg-slate-50">
      <form
        onSubmit={handleSubmit}
        className="w-80 space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
      >
        <div>
          <h1 className="text-lg font-bold text-brand-600">CoverLog</h1>
          <p className="text-sm text-slate-500">{t('auth.subtitle')}</p>
        </div>
        {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        <Field label={t('auth.email')}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className={inputClass}
          />
        </Field>
        <Field label={t('auth.password')}>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className={inputClass}
          />
        </Field>
        <Button type="submit" disabled={busy} className="w-full">
          {t('auth.signIn')}
        </Button>
      </form>
    </div>
  )
}
