import type { Database } from '@/types/database'

export type MemberRole = Database['public']['Enums']['trip_role']

/** Papéis que um convite ou uma alteração podem atribuir (nunca `owner`). Fonte única. */
export const ASSIGNABLE_ROLES = ['editor', 'viewer'] as const
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number]

export const ROLE_LABELS: Record<MemberRole, string> = {
  owner: 'Dono',
  editor: 'Editor',
  viewer: 'Leitor',
}

export const ROLE_HINTS: Record<AssignableRole, string> = {
  editor: 'Pode contribuir com a viagem.',
  viewer: 'Só acompanha a viagem.',
}

export function isAssignableRole(value: string): value is AssignableRole {
  return ASSIGNABLE_ROLES.some((role) => role === value)
}
