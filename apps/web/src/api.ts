import { createApiClient } from '@coverlog/api-client'

export const apiBaseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:4000'

export const api = createApiClient({ baseUrl: apiBaseUrl })

export async function apiGet<T>(path: string): Promise<T> {
  return api.request<T>(path)
}

export async function apiSend<T>(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<T> {
  return api.request<T>(path, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
}
