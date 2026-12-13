import { useQuery } from '@tanstack/react-query'
import { apiGet } from '../api.ts'
import { EmptyState, Spinner } from '../components/ui.tsx'
import { useApp } from '../state.tsx'

export function TemplatesPage() {
  const { t } = useApp()
  const { data, isLoading } = useQuery({
    queryKey: ['templates'],
    queryFn: () =>
      apiGet<{ templates: { id: string; name: string; description: string | null }[] }>(
        '/api/templates',
      ),
  })

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t('templates.title')}</h1>
      {isLoading ? (
        <Spinner />
      ) : !data || data.templates.length === 0 ? (
        <EmptyState>{t('templates.empty')}</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {data.templates.map((tpl) => (
            <li key={tpl.id} className="p-3 text-sm">
              <p className="font-medium">{tpl.name}</p>
              <p className="text-xs text-slate-500">{tpl.description}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
