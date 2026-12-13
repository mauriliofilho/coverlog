import type { vehicleInput } from '@coverlog/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { apiGet, apiSend } from '../api.ts'
import { Button, EmptyState, Field, inputClass, Spinner } from '../components/ui.tsx'
import { useApp } from '../state.tsx'

export function VehiclesPage() {
  const { t, me } = useApp()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['vehicles', search],
    queryFn: () =>
      apiGet<{
        vehicles: {
          id: string
          plate: string | null
          vin: string | null
          make: string
          model: string
          year: number
          currentMileage: number
          customerName: string | null
        }[]
      }>(`/api/vehicles${search ? `?q=${encodeURIComponent(search)}` : ''}`),
  })

  const create = useMutation({
    mutationFn: (input: typeof vehicleInput._input) => apiSend('/api/vehicles', 'POST', input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vehicles'] })
      setShowForm(false)
    },
  })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{t('vehicles.title')}</h1>
        <Button onClick={() => setShowForm((v) => !v)}>{t('vehicles.new')}</Button>
      </div>

      {showForm && (
        <form
          className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-white p-4"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            create.mutate({
              customerId: null,
              make: String(form.get('make')),
              model: String(form.get('model')),
              year: Number(form.get('year')),
              plate: (form.get('plate') as string) || null,
              vin: (form.get('vin') as string) || null,
              currentMileage: Number(form.get('currentMileage') || 0),
            })
          }}
        >
          <Field label={t('vehicles.make')}>
            <input name="make" required className={inputClass} />
          </Field>
          <Field label={t('vehicles.model')}>
            <input name="model" required className={inputClass} />
          </Field>
          <Field label={t('vehicles.year')}>
            <input
              name="year"
              type="number"
              min="1900"
              max="2100"
              required
              className={inputClass}
            />
          </Field>
          <Field label={t('vehicles.plate')}>
            <input name="plate" className={inputClass} />
          </Field>
          <Field label={t('vehicles.vin')}>
            <input name="vin" className={inputClass} />
          </Field>
          <Field label={t('vehicles.currentMileage')}>
            <input name="currentMileage" type="number" min="0" className={inputClass} />
          </Field>
          <div className="col-span-3">
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? <Spinner /> : t('common.create')}
            </Button>
          </div>
        </form>
      )}

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t('vehicles.searchPlaceholder')}
        className={`${inputClass} max-w-xs`}
      />

      {isLoading ? (
        <Spinner />
      ) : !data || data.vehicles.length === 0 ? (
        <EmptyState>{t('vehicles.empty')}</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {data.vehicles.map((v) => (
            <li key={v.id}>
              <Link
                to={`/vehicles/${v.id}`}
                className="flex items-center justify-between p-3 text-sm hover:bg-slate-50"
              >
                <span className="font-medium">
                  {v.plate ?? v.vin ?? `${v.make} ${v.model}`} — {v.make} {v.model} ({v.year})
                </span>
                <span className="text-slate-500">
                  {v.customerName ?? t('vehicles.noCustomer')} · {v.currentMileage}{' '}
                  {me?.dealer.units}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
