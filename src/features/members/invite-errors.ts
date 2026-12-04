/** Códigos estáveis devolvidos pelas funções de convite do banco (`error.message`). */
export const INVITE_ERROR_CODES = [
  'invite_not_found',
  'invite_expired',
  'invite_revoked',
  'invite_used',
  'already_member',
  'not_authenticated',
  'not_trip_owner',
  'invalid_invite_role',
  'too_many_pending_invites',
  'trip_full',
] as const

export type InviteErrorCode = (typeof INVITE_ERROR_CODES)[number]

/** `unknown`: mensagem que o app não reconhece (nunca é exibida crua ao usuário). */
export type InviteErrorKey = InviteErrorCode | 'unknown'

/** Código do Postgres para valor fora do enum `trip_role`. */
const INVALID_ENUM_SQLSTATE = '22P02'

function isInviteErrorCode(value: string): value is InviteErrorCode {
  return INVITE_ERROR_CODES.some((code) => code === value)
}

/**
 * Converte o erro do PostgREST (`message` estável ou SQLSTATE) em um código conhecido.
 * Um papel fora do enum (22P02) equivale a `invalid_invite_role`.
 */
export function parseInviteError(
  error: { message?: string | undefined; code?: string | undefined } | null | undefined,
): InviteErrorKey {
  if (!error) return 'unknown'
  const message = error.message?.trim() ?? ''
  if (isInviteErrorCode(message)) return message
  if (error.code === INVALID_ENUM_SQLSTATE) return 'invalid_invite_role'
  return 'unknown'
}

const MESSAGES: Record<InviteErrorKey, string> = {
  invite_not_found: 'Este convite não existe. Confira se o link foi copiado por inteiro.',
  invite_expired: 'Este convite expirou. Peça um novo link a quem convidou você.',
  invite_revoked: 'Este convite foi cancelado. Peça um novo link a quem convidou você.',
  invite_used: 'Este convite já foi usado. Cada link vale para uma única pessoa.',
  already_member: 'Você já faz parte desta viagem.',
  not_authenticated: 'Sua sessão expirou. Entre de novo para continuar.',
  not_trip_owner: 'Só o dono da viagem pode gerenciar convites.',
  invalid_invite_role: 'Escolha um papel válido para o convite: Editor ou Leitor.',
  too_many_pending_invites: 'Há convites demais esperando. Cancele alguns antes de criar outro.',
  trip_full: 'Esta viagem já está no limite de pessoas. Fale com quem convidou você.',
  unknown: 'Algo deu errado com o convite. Tente de novo em instantes.',
}

/** Mensagem em português para um código de erro de convite. */
export function inviteErrorMessage(key: InviteErrorKey): string {
  return MESSAGES[key]
}

/** Erros que não se resolvem tentando de novo (o convite em si não serve mais). */
export function isTerminalInviteError(key: InviteErrorKey): boolean {
  return (
    key === 'invite_not_found' ||
    key === 'invite_expired' ||
    key === 'invite_revoked' ||
    key === 'invite_used' ||
    key === 'already_member'
  )
}
