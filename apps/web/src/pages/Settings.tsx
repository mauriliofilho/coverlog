import { LOCALES, type Role } from '@coverlog/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiSend } from '../api.ts'
import { Button, Card, Field, inputClass, Spinner } from '../components/ui.tsx'
import { useApp } from '../state.tsx'

export function SettingsPage() {
  const { t, me, refresh, setLocale } = useApp()
  const queryClient = useQueryClient()
  const isAdmin = me?.role === 'ADMIN'

  const { data: team } = useQuery({
    queryKey: ['team'],
    queryFn: () =>
      apiGet<{ members: { userId: string; name: string; email: string; role: Role }[] }>(
        '/api/team',
      ),
    enabled: isAdmin,
  })
  const { data: usage } = useQuery({
    queryKey: ['ai-usage'],
    queryFn: () =>
      apiGet<{
        usage: { calls: number; inputTokens: number; outputTokens: number; costCents: number }
      }>('/api/ai/usage'),
    enabled: isAdmin,
  })

  const saveDealer = useMutation({
    mutationFn: (input: Record<string, unknown>) => apiSend('/api/dealer', 'PATCH', input),
    onSuccess: async () => {
      await refresh()
      queryClient.invalidateQueries()
    },
  })

  if (!me) return <Spinner />

  async function handleDealerSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    saveDealer.mutate({
      name: String(f.get('name')),
      locale: f.get('locale') as (typeof LOCALES)[number],
      aiEnabled: f.get('aiEnabled') === 'on',
      aiMonthlyCostCapCents: f.get('cap') ? Math.round(Number(f.get('cap')) * 100) : 0,
    })
    setLocale(f.get('locale') as (typeof LOCALES)[number])
  }

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold">{t('settings.title')}</h1>

      <Card className="p-4">
        <h2 className="mb-3 font-semibold">{t('settings.dealer')}</h2>
        <form onSubmit={handleDealerSubmit} className="grid grid-cols-2 gap-3">
          <Field label={t('settings.dealerName')}>
            <input name="name" defaultValue={me.dealer.name} required className={inputClass} />
          </Field>
          <Field label={t('settings.locale')}>
            <select name="locale" defaultValue={me.dealer.locale} className={inputClass}>
              {LOCALES.map((l) => (
                <option key={l} value={l}>
                  {l === 'en' ? 'English' : 'Português'}
                </option>
              ))}
            </select>
          </Field>
          {isAdmin && (
            <div className="col-span-2 space-y-2 rounded-lg bg-slate-50 p-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="aiEnabled" defaultChecked={me.dealer.aiEnabled} />
                {t('settings.aiEnabled')}
              </label>
              <Field label={t('settings.aiCap')}>
                <input
                  name="cap"
                  type="number"
                  step="1"
                  min="0"
                  defaultValue={(me.dealer.aiMonthlyCostCapCents ?? 0) / 100}
                  className={inputClass}
                />
              </Field>
              <p className="text-xs text-slate-500">{t('settings.aiCapHint')}</p>
            </div>
          )}
          <div>
            <Button type="submit" disabled={saveDealer.isPending}>
              {saveDealer.isPending ? <Spinner /> : t('common.save')}
            </Button>
          </div>
        </form>
      </Card>

      {isAdmin && team && (
        <Card className="p-4">
          <h2 className="mb-3 font-semibold">{t('settings.team')}</h2>
          <ul className="space-y-1 text-sm">
            {team.members.map((m) => (
              <li key={m.userId} className="flex justify-between">
                <span>
                  {m.name} · {m.email}
                </span>
                <span className="text-slate-500">{t(`role.${m.role}`)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {isAdmin && usage && (
        <Card className="p-4">
          <h2 className="mb-3 font-semibold">{t('ai.usageTitle')}</h2>
          <dl className="grid grid-cols-4 gap-2 text-sm">
            <div>
              <dt className="text-xs text-slate-500">{t('ai.calls')}</dt>
              <dd className="font-bold">{usage.usage.calls}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('ai.inputTokens')}</dt>
              <dd className="font-bold">{usage.usage.inputTokens.toLocaleString()}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('ai.outputTokens')}</dt>
              <dd className="font-bold">{usage.usage.outputTokens.toLocaleString()}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('ai.estimatedCost')}</dt>
              <dd className="font-bold">$ {(usage.usage.costCents / 100).toFixed(2)}</dd>
            </div>
          </dl>
        </Card>
      )}
    </div>
  )
}
