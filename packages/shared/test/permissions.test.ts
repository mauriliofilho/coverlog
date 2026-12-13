import { describe, expect, it } from 'vitest'
import { can } from '../src/permissions.ts'

describe('permission matrix', () => {
  it('ADMIN can do everything', () => {
    expect(can('ADMIN', 'dealer:settings')).toBe(true)
    expect(can('ADMIN', 'draft:review')).toBe(true)
    expect(can('ADMIN', 'ai:settings')).toBe(true)
  })

  it('ADVISOR runs AI and reviews drafts but cannot change dealer settings', () => {
    expect(can('ADVISOR', 'ai:run')).toBe(true)
    expect(can('ADVISOR', 'draft:review')).toBe(true)
    expect(can('ADVISOR', 'document:delete')).toBe(true)
    expect(can('ADVISOR', 'dealer:settings')).toBe(false)
    expect(can('ADVISOR', 'ai:settings')).toBe(false)
    expect(can('ADVISOR', 'team:manage')).toBe(false)
  })

  it('TECHNICIAN writes orders, uploads, runs AI, but cannot review drafts or delete documents', () => {
    expect(can('TECHNICIAN', 'order:write')).toBe(true)
    expect(can('TECHNICIAN', 'document:upload')).toBe(true)
    expect(can('TECHNICIAN', 'ai:run')).toBe(true)
    expect(can('TECHNICIAN', 'assistant:use')).toBe(true)
    expect(can('TECHNICIAN', 'draft:review')).toBe(false)
    expect(can('TECHNICIAN', 'document:delete')).toBe(false)
    expect(can('TECHNICIAN', 'vehicle:write')).toBe(false)
  })

  it('VIEWER can do nothing', () => {
    expect(can('VIEWER', 'order:write')).toBe(false)
    expect(can('VIEWER', 'assistant:use')).toBe(false)
    expect(can('VIEWER', 'ai:run')).toBe(false)
  })
})
