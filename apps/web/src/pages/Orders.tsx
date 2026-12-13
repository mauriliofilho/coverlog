import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { apiGet } from '../api.ts'
import { EmptyState, inputClass, Spinner, StatusBadge } from '../components/ui.tsx'
import { formatDate } from '../format.ts'
import { useApp } from '../state.tsx'

const STATUSES = ['scheduled', 'in_progress', 'completed', 'cancelled'] as const

export function OrdersPage() {
  const { t, locale } = useApp()
  const [status, setStatus] = useState<string>('')

  const { data, isLoading } = useQuery({
    queryKey: ['orders', status],
    queryFn: () =>
      apiGet<{
        orders: {
          id: string
          number: string
          status: string
          openedAt: string
          plate: string | null
          make: string
          model: string
          proofMissing: boolean
        }[]
      }>(`/api/orders${status ? `?status=${status}` : ''}`),
  })

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t('orders.title')}</h1>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setStatus('')}
          className={`rounded-md px-3 py-1.5 text-sm ${status === '' ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'}`}
        >
          {t('common.all')}
        </button>
        {STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={`rounded-md px-3 py-1.5 text-sm ${status === s ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'}`}
          >
            {t(`orderStatus.${s}`)}
          </button>
        ))}
      </div>
      {isLoading ? (
        <Spinner />
      ) : !data || data.orders.length === 0 ? (
        <EmptyState>{t('orders.empty')}</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {data.orders.map((order) => (
            <li key={order.id}>
              <Link
                to={`/orders/${order.id}`}
                className="flex items-center justify-between p-3 text-sm hover:bg-slate-50"
              >
                <span className="font-medium">
                  {order.number} — {order.plate ?? `${order.make} ${order.model}`}
                  {order.proofMissing && (
                    <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                      {t('orders.proofMissing')}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-slate-500">{formatDate(locale, order.openedAt)}</span>
                  <StatusBadge status={order.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export { inputClass }
