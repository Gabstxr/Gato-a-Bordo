/**
 * `state` de uma navegação que deve passar pelo `UnsavedChangesGuard` mesmo com alterações (ex.:
 * depois de excluir o registro que estava sendo editado): `navigate(to, { state: SKIP_UNSAVED_GUARD })`.
 */
export const SKIP_UNSAVED_GUARD = { skipUnsavedGuard: true } as const

export function skipsUnsavedGuard(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'skipUnsavedGuard' in state
}
