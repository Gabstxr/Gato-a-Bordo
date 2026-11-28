import type { FailureReason } from '@/lib/request-failure'

import type { ActionErrorKey } from './action-errors'

const CODE_MESSAGES: Record<Exclude<ActionErrorKey, 'unknown'>, string> = {
  member_has_finance: 'Esta pessoa tem despesas ou pagamentos. Edite ou apague antes de tirar ela.',
  self_has_finance: 'Você tem despesas ou pagamentos. Edite ou apague antes de sair.',
  household_full: 'Este casal/família está completo. Tire alguém antes de pôr outra pessoa.',
}

/**
 * Mensagem para uma escrita que falhou: o código do servidor, quando reconhecido, tem
 * prioridade; senão diferencia rede de recusa genérica.
 */
export function failureMessage(reason: FailureReason, code: ActionErrorKey = 'unknown'): string {
  if (code !== 'unknown') return CODE_MESSAGES[code]
  return reason === 'network'
    ? 'Sem conexão com o servidor. Confira sua internet e tente de novo.'
    : 'Não deu certo. Atualize a página: seu papel pode ter mudado.'
}
