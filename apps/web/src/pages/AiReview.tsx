import type { ServiceRecordDraft, WarrantyPlanDraft } from '@coverlog/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { apiGet, apiSend } from '../api.ts'
import { Button, Card, EmptyState, Spinner, StatusBadge } from '../components/ui.tsx'
import { formatDate, formatMoneyCents } from '../format.ts'
import { useApp } from '../state.tsx'

interface Draft {
  id: string
  type: 'service_record' | 'warranty_plan'
  status: 'pending' | 'approved' | 'rejected'
  payload: Record<string, unknown>
  warnings: string[]
}

export function AiReviewPage() {
  const { t, me } = useApp()
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['drafts'],
    queryFn: () => apiGet<{ drafts: Draft[] }>('/api/ai/drafts?status=pending'),
  })

  const approve = useMutation({
    mutationFn: (draft: Draft) =>
      apiSend<{ ok: boolean }>(`/api/ai/drafts/${draft.id}/approve`, 'POST', {
        payload: draft.payload,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['drafts'] }),
  })
  const reject = useMutation({
    mutationFn: (draftId: string) => apiSend(`/api/ai/drafts/${draftId}/reject`, 'POST'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['drafts'] }),
  })

  if (isLoading) return <Spinner />
  if (!me?.dealer.aiEnabled) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold">{t('ai.review')}</h1>
        <EmptyState>{t('ai.disabledHint')}</EmptyState>
      </div>
    )
  }

  const drafts = data?.drafts ?? []
  const selected = selectedId ? drafts.find((d) => d.id === selectedId) : drafts[0]

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t('ai.review')}</h1>
      {drafts.length === 0 ? (
        <EmptyState>{t('ai.noDrafts')}</EmptyState>
      ) : (
        <div className="grid grid-cols-[220px_1fr] gap-4">
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {drafts.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(d.id)}
                  className={`w-full cursor-pointer p-3 text-left text-sm ${selected?.id === d.id ? 'bg-brand-600 text-white' : 'hover:bg-slate-50'}`}
                >
                  {d.type === 'service_record' ? '📄 ' : '📋 '}
                  {d.type}
                </button>
              </li>
            ))}
          </ul>
          {selected && (
            <DraftDetail
              draft={selected}
              onApprove={() => approve.mutate(selected)}
              onReject={() => reject.mutate(selected.id)}
            />
          )}
        </div>
      )}
      {approve.isPending || reject.isPending ? <Spinner /> : null}
    </div>
  )
}

function DraftDetail({
  draft,
  onApprove,
  onReject,
}: {
  draft: Draft
  onApprove: () => void
  onReject: () => void
}) {
  const { t } = useApp()
  return (
    <Card className="space-y-4 p-4">
      {draft.type === 'service_record' ? (
        <ServiceRecordView draft={draft.payload as unknown as ServiceRecordDraft} />
      ) : (
        <PlanView draft={draft.payload as unknown as WarrantyPlanDraft} />
      )}
      {draft.warnings.length > 0 && (
        <div className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">
          <p className="font-semibold">{t('ai.warnings')}</p>
          <ul className="list-inside list-disc">
            {draft.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex gap-2">
        <Button onClick={onApprove}>{t('ai.approve')}</Button>
        <Button variant="ghost" onClick={onReject}>
          {t('ai.reject')}
        </Button>
      </div>
    </Card>
  )
}

function ServiceRecordView({ draft }: { draft: ServiceRecordDraft }) {
  const { t, locale } = useApp()
  const confidence = (c: number | null) =>
    c !== null && c < 0.7 ? <span className="text-amber-600">⚠</span> : null
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-2">
        <StatusBadge status="pending" />
        <span>
          {t(
            `docType.${draft.docClass === 'invoice' ? 'invoice' : draft.docClass === 'service_order' ? 'service_order' : 'other'}`,
          )}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        <FieldView
          label={t('ai.serviceDate')}
          value={formatDate(locale, draft.serviceDate.value)}
          conf={draft.serviceDate.confidence}
        />
        <FieldView
          label={t('orders.odometer')}
          value={draft.odometer.value?.toString() ?? '—'}
          conf={draft.odometer.confidence}
        />
        <FieldView label="VIN" value={draft.vin.value ?? '—'} conf={draft.vin.confidence} />
        <FieldView
          label={t('vehicles.plate')}
          value={draft.plate.value ?? '—'}
          conf={draft.plate.confidence}
        />
        <FieldView
          label={t('ai.workshop')}
          value={draft.workshop.value ?? '—'}
          conf={draft.workshop.confidence}
        />
        <FieldView
          label={t('ai.orderNumber')}
          value={draft.orderNumber.value ?? '—'}
          conf={draft.orderNumber.confidence}
        />
      </dl>
      {draft.operations.length > 0 && (
        <ul className="list-inside list-disc">
          {draft.operations.map((op) => (
            <li key={`${op.name.value}:${op.name.quote}:${op.costCents ?? 'no-cost'}`}>
              {op.name.value} {confidence(op.name.confidence)}
              {op.costCents !== null
                ? ` · ${formatMoneyCents(locale, op.costCents, draft.totals.currency ?? 'USD')}`
                : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PlanView({ draft }: { draft: WarrantyPlanDraft }) {
  const { t, locale } = useApp()
  return (
    <div className="space-y-3 text-sm">
      <p className="font-semibold">{draft.name.value}</p>
      <dl className="grid grid-cols-2 gap-2">
        <FieldView
          label={t('plans.startDate')}
          value={formatDate(locale, draft.period.startDate.value)}
          conf={draft.period.startDate.confidence}
        />
        <FieldView
          label={t('plans.endDate')}
          value={formatDate(locale, draft.period.endDate.value)}
          conf={draft.period.endDate.confidence}
        />
        <FieldView
          label={t('plans.deductible')}
          value={formatMoneyCents(locale, draft.deductibleCents.value, 'USD')}
          conf={draft.deductibleCents.confidence}
        />
      </dl>
      <ul className="list-inside list-disc">
        {draft.schedule.map((slot) => (
          <li
            key={`${slot.title.value}:${slot.dueMileage.value ?? 'any-mileage'}:${slot.dueMonths.value ?? 'any-month'}`}
          >
            {slot.title.value} — {slot.dueMileage.value ?? '?'} km / {slot.dueMonths.value ?? '?'}m
          </li>
        ))}
      </ul>
    </div>
  )
}

function FieldView({ label, value, conf }: { label: string; value: string; conf: number | null }) {
  const { t } = useApp()
  return (
    <div>
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd>
        {value}{' '}
        {conf !== null && conf < 0.7 && (
          <span className="text-xs text-amber-600">⚠ {t('ai.lowConfidence')}</span>
        )}
      </dd>
    </div>
  )
}
