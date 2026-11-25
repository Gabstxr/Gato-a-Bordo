/** Códigos estáveis (`error.message`, SQLSTATE P0001) devolvidos pelo banco nas escritas de membros. */
const ACTION_ERROR_CODES = ['member_has_finance', 'household_full'] as const

type ActionErrorCode = (typeof ACTION_ERROR_CODES)[number]

/**
 * `self_has_finance`: o mesmo `member_has_finance`, mas ao SAIR da viagem (mensagem em
 * primeira pessoa). `unknown`: nunca é exibido cru ao usuário.
 */
export type ActionErrorKey = ActionErrorCode | 'self_has_finance' | 'unknown'

function isActionErrorCode(value: string): value is ActionErrorCode {
  return ACTION_ERROR_CODES.some((code) => code === value)
}

export function parseActionError(
  error: { message?: string | undefined; code?: string | undefined } | null | undefined,
  selfAction = false,
): ActionErrorKey {
  const message = error?.message?.trim() ?? ''
  if (!isActionErrorCode(message)) return 'unknown'
  return selfAction && message === 'member_has_finance' ? 'self_has_finance' : message
}
