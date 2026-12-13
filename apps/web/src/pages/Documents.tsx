import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, apiGet } from '../api.ts'
import { Button, EmptyState, Spinner } from '../components/ui.tsx'
import { formatDate } from '../format.ts'
import { useApp } from '../state.tsx'

export function DocumentsPage() {
  const { t, locale } = useApp()
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['documents'],
    queryFn: () =>
      apiGet<{
        documents: {
          id: string
          fileName: string
          type: string
          mimeType: string
          sizeBytes: number
          createdAt: string
          aiState: string
        }[]
      }>('/api/documents'),
  })

  const readWithAi = useMutation({
    mutationFn: (documentId: string) =>
      api.request('/api/ai/extract', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ documentIds: [documentId] }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['documents'] }),
  })

  const remove = useMutation({
    mutationFn: (documentId: string) =>
      api.request(`/api/documents/${documentId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['documents'] }),
  })

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t('documents.title')}</h1>
      {isLoading ? (
        <Spinner />
      ) : !data || data.documents.length === 0 ? (
        <EmptyState>{t('documents.empty')}</EmptyState>
      ) : (
        <table className="w-full rounded-xl border border-slate-200 bg-white text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
              <th className="p-3">{t('documents.fileName')}</th>
              <th className="p-3">{t('documents.type')}</th>
              <th className="p-3">{t('documents.size')}</th>
              <th className="p-3">{t('documents.uploadedAt')}</th>
              <th className="p-3">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {data.documents.map((d) => (
              <tr key={d.id} className="border-b border-slate-50">
                <td className="p-3 font-medium">📄 {d.fileName}</td>
                <td className="p-3">{t(`docType.${d.type}` as 'docType.invoice')}</td>
                <td className="p-3 text-slate-500">{Math.round(d.sizeBytes / 1024)} KB</td>
                <td className="p-3 text-slate-500">
                  {formatDate(locale, d.createdAt.slice(0, 10))}
                </td>
                <td className="space-x-2 whitespace-nowrap p-3">
                  <a
                    href={`http://localhost:4000/api/documents/${d.id}/download`}
                    className="text-brand-600 hover:underline"
                  >
                    {t('documents.download')}
                  </a>
                  {d.aiState === 'unread' && (
                    <Button
                      variant="ghost"
                      onClick={() => readWithAi.mutate(d.id)}
                      disabled={readWithAi.isPending}
                    >
                      {t('documents.readWithAI')}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    onClick={() => remove.mutate(d.id)}
                    disabled={remove.isPending}
                  >
                    {t('common.delete')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
