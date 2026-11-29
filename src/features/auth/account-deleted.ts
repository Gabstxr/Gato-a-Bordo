/** Estado do histórico com que a Conta leva ao Início depois de excluir a conta. */
export const ACCOUNT_DELETED_STATE = { accountDeleted: true } as const

/** `true` se `location.state` veio da exclusão de conta. */
export function isAccountDeletedState(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    'accountDeleted' in state &&
    state.accountDeleted === true
  )
}
