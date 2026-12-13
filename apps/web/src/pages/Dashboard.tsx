import type { DashboardSummary } from '@coverlog/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { apiGet } from '../api.ts'
import { Card, EmptyState, Spinner, StatusBadge } from '../components/ui.tsx'
import { formatDate } from '../format.ts'
import { useApp } from '../state.tsx'

export function DashboardPage() {
  const { t, locale, me } = useApp()
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiGet<DashboardSummary>('/api/dashboard'),
  })

  if (isLoading) return <Spinner />
  if (!data) return null

  const tiles = [
    { label: t('dashboard.vehiclesUnderCover'), value: data.vehiclesUnderCover, to: '/vehicles' },
    { label: t('dashboard.dueSoon'), value: data.dueSoon, to: '/orders' },
    { label: t('dashboard.overdue'), value: data.overdue, to: '/orders' },
    { label: t('dashboard.proofMissing'), value: data.proofMissing, to: '/orders' },
    { label: t('dashboard.plansExpiring'), value: data.plansExpiring, to: '/vehicles' },
  ]

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">
        {t('dashboard.title')}{' '}
        <span className="text-sm font-normal text-slate-500">· {me?.dealer.name}</span>
      </h1>
      <div className="grid grid-cols-5 gap-3">
        {tiles.map((tile) => (
          <Link key={tile.label} to={tile.to}>
            <Card className="p-4 transition hover:border-brand-600">
              <p className="text-2xl font-bold text-brand-600">{tile.value}</p>
              <p className="text-xs text-slate-500">{tile.label}</p>
            </Card>
          </Link>
        ))}
      </div>

      <section>
        <h2 className="mb-2 font-semibold">{t('dashboard.overdueList')}</h2>
        {data.overdueList.length === 0 ? (
          <EmptyState>{t('dashboard.noOverdue')}</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {data.overdueList.map((item) => (
              <li
                key={`${item.planId}:${item.title}:${item.dueMileage ?? item.dueDate}`}
                className="flex items-center justify-between p-3 text-sm"
              >
                <Link to={`/vehicles/${item.vehicleId}`} className="font-medium hover:underline">
                  {item.plate ?? `${item.make} ${item.model}`} — {item.title}
                </Link>
                <span className="flex items-center gap-3">
                  <span className="text-slate-500">{item.customerName ?? item.planName}</span>
                  <StatusBadge status={item.status} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-semibold">{t('dashboard.upcoming')}</h2>
        {data.upcoming.length === 0 ? (
          <EmptyState>{t('dashboard.noUpcoming')}</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {data.upcoming.map((item) => (
              <li
                key={`${item.planId}:${item.title}:${item.dueMileage ?? item.dueDate}`}
                className="flex items-center justify-between p-3 text-sm"
              >
                <Link to={`/vehicles/${item.vehicleId}`} className="font-medium hover:underline">
                  {item.plate ?? `${item.make} ${item.model}`} — {item.title}
                </Link>
                <span className="text-slate-500">
                  {item.dueDate
                    ? formatDate(locale, item.dueDate)
                    : t('dashboard.atMileage', { mileage: item.dueMileage ?? 0 })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
