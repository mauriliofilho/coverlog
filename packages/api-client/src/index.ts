export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export interface CreateClientOptions {
  baseUrl: string
  /** Web: cookies ride along automatically; mobile: bearer token. */
  getToken?: () => string | null
}

export interface UploadInput {
  vehicleId: string
  type: string
  orderId?: string | null
  planId?: string | null
  file: File | { uri: string; name: string; type: string }
  readWithAi?: boolean
}

/** RN asset → web File adapter for the multipart upload. */
async function toWebFile(file: UploadInput['file']): Promise<File> {
  if (file instanceof File) return file
  const response = await fetch(file.uri)
  const blob = await response.blob()
  return new File([blob], file.name, { type: file.type })
}

export function createApiClient(options: CreateClientOptions) {
  const { baseUrl, getToken } = options

  async function raw(path: string, init?: RequestInit): Promise<Response> {
    const headers = new Headers(init?.headers)
    const token = getToken?.()
    if (token) headers.set('authorization', `Bearer ${token}`)
    return fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    })
  }

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await raw(path, init)
    if (!res.ok) {
      let code = `http_${res.status}`
      let message = res.statusText
      try {
        const body = (await res.json()) as { error: { code: string; message: string } }
        code = body.error.code
        message = body.error.message
      } catch {
        // non-JSON error body
      }
      throw new ApiError(res.status, code, message)
    }
    return res.json() as Promise<T>
  }

  async function send<T>(
    path: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
  ): Promise<T> {
    return request<T>(path, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  }

  return {
    request,
    send,
    raw,
    async login(email: string, password: string) {
      return request<{ token: string; user: { id: string; name: string; email: string } }>(
        '/api/auth/login',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email, password }),
        },
      )
    },
    async logout() {
      await request('/api/auth/logout', { method: 'POST' })
    },
    async upload(input: UploadInput): Promise<{ documentId: string; aiJobId: string | null }> {
      const file = await toWebFile(input.file)
      const form = new FormData()
      form.set('file', file)
      form.set('vehicleId', input.vehicleId)
      form.set('type', input.type)
      if (input.orderId) form.set('orderId', input.orderId)
      if (input.planId) form.set('planId', input.planId)
      if (input.readWithAi) form.set('readWithAi', 'true')
      const res = await raw('/api/documents', { method: 'POST', body: form })
      if (!res.ok) {
        let code = `http_${res.status}`
        let message = res.statusText
        try {
          const body = (await res.json()) as { error: { code: string; message: string } }
          code = body.error.code
          message = body.error.message
        } catch {
          // non-JSON error body
        }
        throw new ApiError(res.status, code, message)
      }
      const body = (await res.json()) as { document: { id: string }; aiJobId: string | null }
      return { documentId: body.document.id, aiJobId: body.aiJobId }
    },
  }
}

export type ApiClient = ReturnType<typeof createApiClient>
