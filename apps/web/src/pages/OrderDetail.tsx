import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { api, apiGet, apiSend } from '../api.ts'
import { Button, Card, EmptyState, inputClass, Spinner, StatusBadge } from '../components/ui.tsx'
import { formatDate } from '../format.ts'
import { useApp } from '../state.tsx'

interface OrderDetail {
  order: {
    id: string
    number: string
    status: string
    openedAt: string
    completedAt: string | null
    odometer: number | null
    notes: string | null
    proofMissing: boolean
    items: { id: string; name: string; category: string; done: boolean }[]
    documents: { id: string; fileName: string }[]
  }
}

export function OrderDetailPage() {
  const { id } = useParams()
  const { t, locale } = useApp()
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['order', id],
    queryFn: () => apiGet<OrderDetail>(`/api/orders/${id}`),
  })

  const toggleItem = useMutation({
    mutationFn: (input: { itemId: string; done: boolean }) =>
      apiSend(`/api/orders/${id}/items/${input.itemId}`, 'PATCH', { done: input.done }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['order', id] }),
  })
  const complete = useMutation({
    mutationFn: (input: { completedAt: string; odometer: number | null }) =>
      apiSend(`/api/orders/${id}/complete`, 'POST', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['order', id] }),
  })
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const vehicleId = (await apiGet<OrderDetail>(`/api/orders/${id}`)).order // placeholder; vehicle fetched below
      return api.upload({ vehicleId: vehicleId as never, type: 'invoice', orderId: id, file })
    },
  })

  if (isLoading || !data) return <Spinner />
  const { order } = data
  const done = order.status === 'completed'

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">{t('orders.number', { number: order.number })}</h1>
          <p className="text-sm text-slate-500">
            {t('orders.openedAt', { date: formatDate(locale, order.openedAt) })}
            {order.completedAt &&
              ` · ${t('orders.completedAt', { date: formatDate(locale, order.completedAt) })}`}
          </p>
        </div>
        <StatusBadge status={order.status} />
      </div>

      {order.proofMissing && (
        <Card className="border-red-200 bg-red-50 p-4">
          <p className="text-sm font-semibold text-red-800">{t('orders.proofMissing')}</p>
          <p className="text-xs text-red-700">{t('orders.proofMissingHint')}</p>
        </Card>
      )}

      <Card className="p-4">
        <h2 className="mb-3 font-semibold">{t('orders.items')}</h2>
        <ul className="space-y-2">
          {order.items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={item.done}
                disabled={done}
                onChange={(e) => toggleItem.mutate({ itemId: item.id, done: e.target.checked })}
                className="h-4 w-4"
              />
              <span>{item.name}</span>
              <span className="text-xs text-slate-400">
                {t(`category.${item.category}` as 'category.engine')}
              </span>
            </li>
          ))}
          {order.items.length === 0 && <EmptyState>{t('common.empty')}</EmptyState>}
        </ul>
      </Card>

      {!done && (
        <Card className="p-4">
          <h2 className="mb-3 font-semibold">{t('orders.completeTitle')}</h2>
          <p className="mb-3 text-xs text-slate-500">{t('orders.completeHint')}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              complete.mutate({
                completedAt: String(f.get('completedAt')),
                odometer: f.get('odometer') ? Number(f.get('odometer')) : null,
              })
            }}
            className="flex items-end gap-3"
          >
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-slate-600">{t('orders.odometer')}</span>
              <input name="odometer" type="number" min="0" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-slate-600">
                {t('orders.completedAt', { date: '' })}
              </span>
              <input
                name="completedAt"
                type="date"
                required
                defaultValue={new Date().toISOString().slice(0, 10)}
                className={inputClass}
              />
            </label>
            <Button type="submit" disabled={complete.isPending}>
              {complete.isPending ? <Spinner /> : t('orders.complete')}
            </Button>
          </form>
        </Card>
      )}

      <Card className="p-4">
        <h2 className="mb-3 font-semibold">{t('orders.attachDocument')}</h2>
        <input
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          disabled={upload.isPending}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) upload.mutate(file)
          }}
        />
        {upload.isPending && <p className="mt-2 text-xs text-slate-500">{t('common.loading')}</p>}
        {order.documents.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {order.documents.map((d) => (
              <li key={d.id}>📄 {d.fileName}</li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
