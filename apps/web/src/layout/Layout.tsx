import { LOCALES } from '@coverlog/shared'
import { useQueryClient } from '@tanstack/react-query'
import { NavLink, Outlet, useNavigate } from 'react-router'
import { doLogout, useApp } from '../state.tsx'
import { AssistantPanel } from './AssistantPanel.tsx'

const NAV = [
  { to: '/', label: 'nav.dashboard' },
  { to: '/vehicles', label: 'nav.vehicles' },
  { to: '/orders', label: 'nav.services' },
  { to: '/documents', label: 'nav.documents' },
  { to: '/templates', label: 'nav.templates' },
  { to: '/ai', label: 'nav.ai' },
  { to: '/settings', label: 'nav.settings' },
] as const

export function Layout() {
  const { me, setMe, t, locale, setLocale } = useApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  async function handleLogout() {
    await doLogout()
    setMe(null)
    queryClient.clear()
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex h-full">
      <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="px-4 py-4 text-lg font-bold text-brand-600">CoverLog</div>
        <nav className="flex-1 space-y-0.5 px-2">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `block rounded-md px-3 py-2 text-sm ${isActive ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`
              }
            >
              {t(item.label)}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-3 text-xs text-slate-500">
          <p className="font-semibold text-slate-700">{me?.dealer.name}</p>
          <p>
            {me?.user.name} · {t(`role.${me?.role ?? 'VIEWER'}` as 'role.ADMIN')}
          </p>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto bg-slate-50 p-6">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>

      <div className="flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
          <span className="text-sm font-semibold">{t('nav.assistant')}</span>
          <select
            aria-label={t('nav.language')}
            value={locale}
            onChange={(e) => setLocale(e.target.value as (typeof LOCALES)[number])}
            className="rounded-md border border-slate-300 px-1.5 py-0.5 text-xs"
          >
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {l === 'en' ? 'English' : 'Português'}
              </option>
            ))}
          </select>
        </div>
        <AssistantPanel />
        <button
          type="button"
          onClick={handleLogout}
          className="cursor-pointer border-t border-slate-200 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
        >
          {t('auth.signOut')}
        </button>
      </div>
    </div>
  )
}
