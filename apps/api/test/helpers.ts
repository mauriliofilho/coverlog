import app from '../src/app.ts'
import { runSeed } from '../src/seed.ts'

export { app }

export async function freshSeed(): Promise<void> {
  await runSeed()
}

export async function login(email: string, password = 'demo1234'): Promise<string> {
  const res = await app.request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
    headers: { 'content-type': 'application/json' },
  })
  if (!res.ok) throw new Error(`login failed for ${email}: ${res.status}`)
  const body = (await res.json()) as { token: string }
  return body.token
}

/** Authenticated request against the Hono app (bearer style, like mobile). */
export async function api(token: string, path: string, init?: RequestInit): Promise<Response> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    ...((init?.headers as Record<string, string>) ?? {}),
  }
  if (init?.body && !(init.body instanceof FormData) && typeof init.body === 'string') {
    headers['content-type'] = 'application/json'
  }
  return app.request(path, { ...init, headers })
}

export async function jsonOf<T>(res: Response): Promise<T> {
  return (await res.json()) as T
}

export function required<T>(value: T | null | undefined): T {
  if (value == null) throw new Error('Expected test data is missing')
  return value
}

export function errorBody(res: Response): Promise<{ error: { code: string; message: string } }> {
  return res.json() as Promise<{ error: { code: string; message: string } }>
}

/** Minimal bytes with a real PNG signature. */
export function pngBytes(): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ])
}

export function pdfBytes(text = 'test document'): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`%PDF-1.4\n${text}\n%%EOF\n`)
}
