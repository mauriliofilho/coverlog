import { useChat } from '@ai-sdk/react'
import { useMutation } from '@tanstack/react-query'
import { DefaultChatTransport } from 'ai'
import { useEffect, useState } from 'react'
import { apiBaseUrl } from '../api.ts'
import { Button, inputClass, Spinner } from '../components/ui.tsx'
import { useApp } from '../state.tsx'

export function AssistantPanel() {
  const { t } = useApp()
  const [draftMessage, setDraftMessage] = useState('')
  const [threadId, setThreadId] = useState<string | null>(null)
  const [threadError, setThreadError] = useState<string | null>(null)

  const createThread = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${apiBaseUrl}/api/assistant/threads`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      })
      if (!res.ok) throw new Error('thread')
      const body = (await res.json()) as { thread: { id: string } }
      return body.thread.id
    },
  })

  // Recreate the chat once a thread exists so `api` can be a fixed string.
  const chat = useChat({
    transport: new DefaultChatTransport({
      api: threadId ? `${apiBaseUrl}/api/assistant/threads/${threadId}/messages` : undefined,
      credentials: 'include',
    }),
    onError: () => setThreadError(t('errors.network')),
  })

  // If messages leaked in from a previous state (e.g. thread recreated), reset.
  useEffect(() => {
    if (!threadId) setThreadError(null)
  }, [threadId])

  async function handleSend(e: React.FormEvent) {
    e.preventDefault()
    setThreadError(null)
    if (!draftMessage.trim()) return
    try {
      const id = threadId ?? (await createThread.mutateAsync())
      if (!threadId) setThreadId(id)
      // Give React one tick to recreate the transport with the new api URL.
      await new Promise((resolve) => setTimeout(resolve, 0))
      void chat.sendMessage({ text: draftMessage })
      setDraftMessage('')
    } catch {
      setThreadError(t('errors.network'))
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {threadError && <p className="text-xs text-red-600">{threadError}</p>}
        {chat.messages.length === 0 && !createThread.isPending && (
          <p className="pt-8 text-center text-xs text-slate-400">{t('assistant.emptyThread')}</p>
        )}
        {(createThread.isPending || chat.status === 'submitted') && (
          <p className="text-xs text-slate-400">{t('assistant.thinking')}</p>
        )}
        {chat.messages.map((message) => (
          <div
            key={message.id}
            className={`rounded-lg p-2 text-sm ${message.role === 'user' ? 'ml-6 bg-brand-600 text-white' : 'mr-6 bg-slate-100 text-slate-800'}`}
          >
            {message.parts.map((part) =>
              part.type === 'text' ? (
                <p key={`${message.id}:${part.text}`} className="whitespace-pre-wrap">
                  {part.text}
                </p>
              ) : null,
            )}
          </div>
        ))}
      </div>
      <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-slate-200 p-2">
        <input
          value={draftMessage}
          onChange={(e) => setDraftMessage(e.target.value)}
          placeholder={t('assistant.placeholder')}
          className={`${inputClass} flex-1`}
        />
        {chat.status === 'streaming' ? (
          <Button type="button" variant="ghost" onClick={() => chat.stop()}>
            {t('assistant.stop')}
          </Button>
        ) : (
          <Button type="submit" disabled={!draftMessage.trim()}>
            {createThread.isPending ? <Spinner /> : t('assistant.send')}
          </Button>
        )}
      </form>
    </div>
  )
}
