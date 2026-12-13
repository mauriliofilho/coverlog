import { beforeAll, describe, expect, it } from 'vitest'
import { api, app, errorBody, freshSeed, jsonOf, login, required } from './helpers.ts'

beforeAll(freshSeed)

describe('auth', () => {
  it('logs in with valid credentials and returns the session context', async () => {
    const token = await login('admin@primeauto.com')
    expect(token.length).toBeGreaterThan(20)

    const res = await api(token, '/api/auth/me')
    expect(res.status).toBe(200)
    const body = await jsonOf<{
      user: { email: string }
      dealer: { name: string }
      role: string
    }>(res)
    expect(body.user.email).toBe('admin@primeauto.com')
    expect(body.dealer.name).toBe('Prime Auto')
    expect(body.role).toBe('ADMIN')
  })

  it('rejects wrong credentials with a stable error code', async () => {
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@primeauto.com', password: 'wrong-password' }),
      headers: { 'content-type': 'application/json' },
    })
    expect(res.status).toBe(401)
    const body = await errorBody(res)
    expect(body.error.code).toBe('invalid_credentials')
  })

  it('rejects unknown users with the same error', async () => {
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'nobody@nowhere.com', password: 'whatever123' }),
      headers: { 'content-type': 'application/json' },
    })
    expect(res.status).toBe(401)
    expect((await errorBody(res)).error.code).toBe('invalid_credentials')
  })

  it('requires a token for protected routes', async () => {
    const res = await app.request('/api/auth/me')
    expect(res.status).toBe(401)
    expect((await errorBody(res)).error.code).toBe('unauthorized')
  })

  it('invalidates the session after logout', async () => {
    const token = await login('advisor@primeauto.com')
    const logout = await api(token, '/api/auth/logout', { method: 'POST' })
    expect(logout.status).toBe(200)
    const after = await api(token, '/api/auth/me')
    expect(after.status).toBe(401)
  })
})

describe('role restrictions', () => {
  it('VIEWER cannot create vehicles', async () => {
    const token = await login('viewer@primeauto.com')
    const res = await api(token, '/api/vehicles', {
      method: 'POST',
      body: JSON.stringify({
        customerId: null,
        make: 'Fiat',
        model: 'Mobi',
        year: 2024,
        plate: 'TST9T01',
        vin: null,
        currentMileage: 100,
      }),
    })
    expect(res.status).toBe(403)
    expect((await errorBody(res)).error.code).toBe('forbidden')
  })

  it('TECHNICIAN can update orders but cannot create plans', async () => {
    const tech = await login('tech@primeauto.com')
    const vehicles = await jsonOf<{ vehicles: { id: string }[] }>(await api(tech, '/api/vehicles'))
    expect(vehicles.vehicles.length).toBeGreaterThan(0)

    const denied = await api(tech, '/api/plans', {
      method: 'POST',
      body: JSON.stringify({ vehicleId: required(vehicles.vehicles.at(0)).id }),
    })
    expect(denied.status).toBe(403)

    const orders = await jsonOf<{ orders: { id: string }[] }>(await api(tech, '/api/orders'))
    expect(orders.orders.length).toBeGreaterThan(0)
    const patched = await api(tech, `/api/orders/${required(orders.orders.at(0)).id}`, {
      method: 'PATCH',
      body: JSON.stringify({ notes: 'checked by tech' }),
    })
    expect(patched.status).toBe(200)
  })
})
