import type { Action } from '@coverlog/shared'
import { can } from '@coverlog/shared'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { isProd } from '../env.ts'
import { ApiError } from '../http/errors.ts'
import { type AuthInfo, resolveSession } from './session.ts'

export const SESSION_COOKIE = 'coverlog_session'
const SESSION_DAYS = 30

export interface AppEnv {
  Variables: {
    auth: AuthInfo
    sessionToken: string
  }
}

/** Resolves cookie or bearer token into c.var.auth. Throws 401 otherwise. */
export const auth = createMiddleware<AppEnv>(async (c, next) => {
  let token = getCookie(c, SESSION_COOKIE)
  const header = c.req.header('authorization')
  if (!token && header?.startsWith('Bearer ')) token = header.slice('Bearer '.length)
  if (!token) throw new ApiError(401, 'unauthorized', 'Sign in required')

  const info = await resolveSession(token)
  if (!info) throw new ApiError(401, 'unauthorized', 'Session expired or invalid')

  c.set('auth', info)
  c.set('sessionToken', token)
  await next()
})

/** Permission gate for a specific action, e.g. requirePerm('order:write'). */
export function requirePerm(action: Action) {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (!can(c.get('auth').role, action)) {
      throw new ApiError(403, 'forbidden', 'You do not have permission for this action')
    }
    await next()
  })
}

/** Web clients get an HttpOnly cookie; mobile uses the token from the body. */
export function startSessionCookie(c: Parameters<typeof setCookie>[0], token: string): void {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_DAYS * 86_400,
    secure: isProd,
  })
}

export function endSessionCookie(c: Parameters<typeof deleteCookie>[0]): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
}
