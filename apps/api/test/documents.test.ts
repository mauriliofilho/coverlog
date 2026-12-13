import { UPLOAD_MAX_BYTES } from '@coverlog/shared'
import { beforeAll, describe, expect, it } from 'vitest'
import { api, app, errorBody, freshSeed, jsonOf, login, pdfBytes, pngBytes } from './helpers.ts'

beforeAll(freshSeed)

interface DocMeta {
  id: string
  fileName: string
  mimeType: string
  aiState: string
}

async function primeVehicleId(token: string): Promise<string> {
  const list = await jsonOf<{ vehicles: { id: string; vin: string }[] }>(
    await api(token, '/api/vehicles'),
  )
  const v1 = list.vehicles.find((v) => v.vin.endsWith('001'))
  if (!v1) throw new Error('seed vehicle not found')
  return v1.id
}

function uploadForm(vehicleId: string, file: File, extra: Record<string, string> = {}): FormData {
  const form = new FormData()
  form.set('file', file)
  form.set('vehicleId', vehicleId)
  form.set('type', 'photo')
  for (const [key, value] of Object.entries(extra)) form.set(key, value)
  return form
}

describe('documents', () => {
  it('uploads, lists, downloads and deletes a document', async () => {
    const token = await login('advisor@primeauto.com')
    const vehicleId = await primeVehicleId(token)
    const bytes = pngBytes()

    const upload = await jsonOf<{ document: { id: string } }>(
      await api(token, '/api/documents', {
        method: 'POST',
        body: uploadForm(vehicleId, new File([bytes], 'proof.png', { type: 'image/png' })),
      }),
    )
    expect(upload.document.id).toBeTruthy()

    const list = await jsonOf<{ documents: DocMeta[] }>(
      await api(token, `/api/documents?vehicleId=${vehicleId}`),
    )
    const doc = list.documents.find((d) => d.id === upload.document.id)
    expect(doc?.mimeType).toBe('image/png')
    expect(doc?.aiState).toBe('unread')

    const download = await api(token, `/api/documents/${upload.document.id}/download`)
    expect(download.status).toBe(200)
    expect(download.headers.get('content-type')).toBe('image/png')
    const downloaded = Buffer.from(await download.arrayBuffer())
    expect(downloaded.equals(Buffer.from(bytes))).toBe(true)

    const deleted = await api(token, `/api/documents/${upload.document.id}`, { method: 'DELETE' })
    expect(deleted.status).toBe(200)
    const after = await api(token, `/api/documents/${upload.document.id}/download`)
    expect(after.status).toBe(404)
  })

  it('rejects files with unsupported signatures', async () => {
    const token = await login('advisor@primeauto.com')
    const vehicleId = await primeVehicleId(token)
    const res = await api(token, '/api/documents', {
      method: 'POST',
      body: uploadForm(
        vehicleId,
        new File([Buffer.from('just some text')], 'notes.txt', { type: 'text/plain' }),
      ),
    })
    expect(res.status).toBe(415)
    expect((await errorBody(res)).error.code).toBe('file_type')
  })

  it('rejects oversized files', async () => {
    const token = await login('advisor@primeauto.com')
    const vehicleId = await primeVehicleId(token)
    const big = new Uint8Array(
      Buffer.concat([Buffer.from(pdfBytes('big')), Buffer.alloc(UPLOAD_MAX_BYTES + 1)]),
    )
    const res = await api(token, '/api/documents', {
      method: 'POST',
      body: uploadForm(vehicleId, new File([big], 'big.pdf', { type: 'application/pdf' })),
    })
    expect(res.status).toBe(413)
    expect((await errorBody(res)).error.code).toBe('file_too_large')
  })

  it("refuses uploads for another dealer's vehicle", async () => {
    const token = await login('owner@othermotors.com')
    const prime = await login('admin@primeauto.com')
    const targetVehicleId = await primeVehicleId(prime)
    const res = await api(token, '/api/documents', {
      method: 'POST',
      body: uploadForm(targetVehicleId, new File([pngBytes()], 'evil.png', { type: 'image/png' })),
    })
    expect(res.status).toBe(404)
  })

  it('download requires a session', async () => {
    const token = await login('advisor@primeauto.com')
    const vehicleId = await primeVehicleId(token)
    const { document } = await jsonOf<{ document: { id: string } }>(
      await api(token, '/api/documents', {
        method: 'POST',
        body: uploadForm(vehicleId, new File([pdfBytes()], 'inv.pdf', { type: 'application/pdf' })),
      }),
    )
    const anonymous = await app.request(`/api/documents/${document.id}/download`)
    expect(anonymous.status).toBe(401)
  })
})
