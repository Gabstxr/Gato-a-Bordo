import type { FailureReason } from '@/lib/request-failure'

import type { ActionErrorKey } from './action-errors'

const CODE_MESSAGES: Record<Exclude<ActionErrorKey, 'unknown'>, string> = {
  member_has_finance:
    'Esta pessoa tem despesas, partes ou acertos nesta viagem. Edite ou apague esses lançamentos antes de removê-la.',
  self_has_finance:
    'Você tem despesas, partes ou acertos nesta viagem. Edite ou apague esses lançamentos antes de sair.',
  household_full: 'Este grupo já está completo. Tire alguém dele antes de adicionar outra pessoa.',
}

/**
 * Mensagem para uma escrita que falhou: o código do servidor, quando reconhecido, tem
 * prioridade; senão diferencia rede de recusa genérica.
 */
export function failureMessage(reason: FailureReason, code: ActionErrorKey = 'unknown'): string {
  if (code !== 'unknown') return CODE_MESSAGES[code]
  return reason === 'network'
    ? 'Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.'
    : 'O servidor recusou a alteração. Atualize a página e tente de novo; suas permissões podem ter mudado.'
}
