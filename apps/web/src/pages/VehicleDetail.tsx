import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { apiGet, apiSend } from '../api.ts'
import { Button, Card, EmptyState, inputClass, Spinner, StatusBadge } from '../components/ui.tsx'
import { formatDate } from '../format.ts'
import { useApp } from '../state.tsx'

interface VehicleDetail {
  vehicle: {
    id: string
    make: string
    model: string
    year: number
    plate: string | null
    vin: string | null
    currentMileage: number
  }
  customer: { name: string } | null
  plans: {
    id: string
    name: string
    health: string
    status: string
    endDate: string | null
    mileageLimit: number | null
    coveredItems: { id: string; name: string; category: string | null }[]
    schedule: {
      id: string
      title: string
      dueDate: string | null
      dueMileage: number | null
      status: string
      operations: { id: string; name: string }[]
    }[]
  }[]
  orders: {
    id: string
    number: string
    status: string
    openedAt: string
    completedAt: string | null
    odometer: number | null
    proofMissing: boolean
    items: { id: string }[]
  }[]
  documents: { id: string; fileName: string; type: string; aiState: string }[]
}

export function VehicleDetailPage() {
  const { id } = useParams()
  const { t, locale } = useApp()
  const queryClient = useQueryClient()
  const [showPlanForm, setShowPlanForm] = useState<'none' | 'template' | 'ai'>('none')

  const { data, isLoading } = useQuery({
    queryKey: ['vehicle', id],
    queryFn: () => apiGet<VehicleDetail>(`/api/vehicles/${id}`),
  })
  const { data: templates } = useQuery({
    queryKey: ['templates'],
    queryFn: () => apiGet<{ templates: { id: string; name: string }[] }>('/api/templates'),
  })

  const fromTemplate = useMutation({
    mutationFn: (input: { templateId: string; startDate: string; startMileage: number }) =>
      apiSend('/api/plans/from-template', 'POST', { vehicleId: id, ...input }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vehicle', id] })
      setShowPlanForm('none')
    },
  })
  const fromDocs = useMutation({
    mutationFn: (input: { documentIds: string[]; startDate: string; startMileage: number }) =>
      apiSend('/api/ai/plan-extract', 'POST', { vehicleId: id, ...input }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vehicle', id] })
      setShowPlanForm('none')
    },
  })

  if (isLoading || !data) return <Spinner />
  const { vehicle, plans, orders, documents } = data
  const activePlans = plans.filter((p) => p.status === 'active')

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">
            {vehicle.make} {vehicle.model} ({vehicle.year})
          </h1>
          <p className="text-sm text-slate-500">
            {vehicle.plate ?? '—'} · {vehicle.vin ?? '—'} · {vehicle.currentMileage} km
          </p>
        </div>
        <div className="relative">
          <Button onClick={() => setShowPlanForm(showPlanForm === 'none' ? 'template' : 'none')}>
            {t('vehicleDetail.createPlan')}
          </Button>
          {showPlanForm !== 'none' && (
            <div className="absolute right-0 z-10 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  const startDate = String(f.get('startDate'))
                  const startMileage = Number(f.get('startMileage'))
                  if (showPlanForm === 'template') {
                    fromTemplate.mutate({
                      templateId: String(f.get('templateId')),
                      startDate,
                      startMileage,
                    })
                  } else {
                    const ids = (f.getAll('documentIds') as string[]).filter(Boolean)
                    fromDocs.mutate({
                      documentIds: ids.length ? ids : documents.slice(0, 2).map((d) => d.id),
                      startDate,
                      startMileage,
                    })
                  }
                }}
              >
                {showPlanForm === 'template' ? (
                  <select name="templateId" className={`${inputClass} w-full`}>
                    {(templates?.templates ?? []).map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select name="documentIds" multiple className={`${inputClass} h-24 w-full`}>
                    {documents.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fileName}
                      </option>
                    ))}
                  </select>
                )}
                <input name="startDate" type="date" required className={`${inputClass} w-full`} />
                <input
                  name="startMileage"
                  type="number"
                  min="0"
                  placeholder={t('plans.startMileage')}
                  className={`${inputClass} w-full`}
                />
                <div className="flex gap-2">
                  <Button type="submit" disabled={fromTemplate.isPending || fromDocs.isPending}>
                    {fromTemplate.isPending || fromDocs.isPending ? (
                      <Spinner />
                    ) : (
                      t('common.create')
                    )}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setShowPlanForm('ai')}>
                    {t('plans.fromDocuments')}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>

      {activePlans.length === 0 && <EmptyState>{t('vehicleDetail.noPlan')}</EmptyState>}
      {activePlans.map((plan) => (
        <Card key={plan.id} className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{plan.name}</h2>
            <StatusBadge status={plan.health} />
          </div>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <p>
              {t('vehicleDetail.expires')}: {formatDate(locale, plan.endDate)}
            </p>
            <p>{t('vehicleDetail.mileageLimit', { mileage: plan.mileageLimit ?? '—' })}</p>
          </div>
          {plan.coveredItems.length > 0 && (
            <p className="text-sm text-slate-600">
              <span className="font-medium">{t('vehicleDetail.coveredItems')}:</span>{' '}
              {plan.coveredItems.map((ci) => ci.name).join(', ')}
            </p>
          )}
          <table className="w-full text-sm">
            <tbody>
              {plan.schedule.map((slot) => (
                <tr key={slot.id} className="border-t border-slate-100">
                  <td className="py-2">{slot.title}</td>
                  <td className="text-slate-500">{formatDate(locale, slot.dueDate)}</td>
                  <td className="text-slate-500">{slot.dueMileage ?? '—'} km</td>
                  <td className="text-right">
                    <StatusBadge status={slot.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ))}

      <section>
        <h2 className="mb-2 font-semibold">{t('vehicleDetail.history')}</h2>
        {orders.length === 0 ? (
          <EmptyState>{t('vehicleDetail.noHistory')}</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {orders.map((order) => (
              <li key={order.id}>
                <Link
                  to={`/orders/${order.id}`}
                  className="flex items-center justify-between p-3 text-sm hover:bg-slate-50"
                >
                  <span className="font-medium">
                    {order.number}
                    {order.proofMissing && (
                      <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                        {t('orders.proofMissing')}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-slate-500">{order.odometer ?? '—'} km</span>
                    <StatusBadge status={order.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-semibold">{t('vehicleDetail.documents')}</h2>
        {documents.length === 0 ? (
          <EmptyState>{t('vehicleDetail.noDocuments')}</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {documents.map((d) => (
              <li key={d.id} className="flex items-center justify-between p-3 text-sm">
                <span>📄 {d.fileName}</span>
                <a
                  href={`http://localhost:4000/api/documents/${d.id}/download`}
                  className="text-brand-600 hover:underline"
                >
                  {t('documents.download')}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
