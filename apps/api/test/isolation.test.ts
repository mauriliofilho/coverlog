import { beforeAll, describe, expect, it } from 'vitest'
import { api, freshSeed, jsonOf, login, required } from './helpers.ts'

beforeAll(freshSeed)

describe('dealer data isolation', () => {
  it('each dealer only sees its own vehicles', async () => {
    const prime = await login('admin@primeauto.com')
    const outro = await login('owner@othermotors.com')

    const primeList = await jsonOf<{ vehicles: { plate: string | null }[] }>(
      await api(prime, '/api/vehicles'),
    )
    expect(primeList.vehicles.length).toBe(5)
    expect(primeList.vehicles.every((v) => v.plate !== 'XYZ9Z99')).toBe(true)

    const outroList = await jsonOf<{ vehicles: { plate: string | null; make: string }[] }>(
      await api(outro, '/api/vehicles'),
    )
    expect(outroList.vehicles.length).toBe(1)
    expect(outroList.vehicles[0]?.make).toBe('Renault')
  })

  it('cross-dealer access by id returns 404, not a leak', async () => {
    const prime = await login('admin@primeauto.com')
    const outro = await login('owner@othermotors.com')

    const primeList = await jsonOf<{ vehicles: { id: string; plate: string | null }[] }>(
      await api(prime, '/api/vehicles'),
    )
    const primeVehicle = primeList.vehicles.find((v) => v.plate === 'ABC1D23')
    expect(primeVehicle).toBeDefined()

    const res = await api(outro, `/api/vehicles/${required(primeVehicle).id}`)
    expect(res.status).toBe(404)
  })

  it('dashboards only count the caller dealer', async () => {
    const prime = await login('admin@primeauto.com')
    const outro = await login('owner@othermotors.com')

    const primeDash = await jsonOf<{ vehiclesUnderCover: number }>(
      await api(prime, '/api/dashboard'),
    )
    expect(primeDash.vehiclesUnderCover).toBe(4) // v1, v2, v3, v5 have plans

    const outroDash = await jsonOf<{ vehiclesUnderCover: number }>(
      await api(outro, '/api/dashboard'),
    )
    expect(outroDash.vehiclesUnderCover).toBe(0)
  })

  it("team management cannot touch another dealer's members", async () => {
    const prime = await login('admin@primeauto.com')
    const outro = await login('owner@othermotors.com')

    const outroTeam = await jsonOf<{ members: { userId: string }[] }>(await api(outro, '/api/team'))
    const outroMember = required(outroTeam.members.at(0))

    const res = await api(prime, `/api/team/${outroMember.userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'VIEWER' }),
    })
    expect(res.status).toBe(404)
  })
})
