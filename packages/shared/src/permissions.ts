import type { Role } from './enums.ts'

export const ACTIONS = [
  'customer:write',
  'vehicle:write',
  'plan:write',
  'template:write',
  'order:write',
  'document:upload',
  'document:delete',
  'ai:run',
  'draft:review',
  'assistant:use',
  'dealer:settings',
  'team:manage',
  'ai:settings',
  'dealer:usage:read',
] as const

export type Action = (typeof ACTIONS)[number]

const MATRIX: Record<Role, readonly Action[]> = {
  ADMIN: [...ACTIONS],
  ADVISOR: [
    'customer:write',
    'vehicle:write',
    'plan:write',
    'template:write',
    'order:write',
    'document:upload',
    'document:delete',
    'ai:run',
    'draft:review',
    'assistant:use',
    'dealer:usage:read',
  ],
  TECHNICIAN: ['order:write', 'document:upload', 'ai:run', 'assistant:use'],
  VIEWER: [],
}

export function can(role: Role, action: Action): boolean {
  return MATRIX[role].includes(action)
}
