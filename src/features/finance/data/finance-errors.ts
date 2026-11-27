import type { FailureReason } from '@/lib/request-failure'

/** Mensagens estáveis (`error.message`) das RPCs e gatilhos do módulo financeiro. */
const SERVER_CODES = [
  'not_authenticated',
  'not_trip_editor',
  'invalid_amount',
  'invalid_description',
  'invalid_category',
  'invalid_spent_on',
  'invalid_split_mode',
  'invalid_splits',
  'invalid_split_amount',
  'invalid_split_shares',
  'duplicate_split_user',
  'expense_not_found',
  'paid_by_not_member',
  'split_user_not_member',
  'split_sum_mismatch',
  'split_not_equal',
  'household_full',
  'invalid_paid_at',
  'expense_splits_inconsistent',
  'member_has_finance',
  'household_not_found',
  'paid_by_not_in_household',
  'household_has_joint_expenses',
  'role_change_not_allowed',
  'too_many_expenses',
  'too_many_settlements',
  'too_many_settlements_by_user',
  'currency_locked',
  'too_many_households',
  'settlement_not_found',
  'not_settlement_recipient',
  'settlement_already_confirmed',
  'expense_already_saved',
  'expense_id_conflict',
] as const

type ServerCode = (typeof SERVER_CODES)[number]

/**
 * Chave de erro das escritas financeiras.
 * - `duplicate_household_name`: violação de unicidade (23505) do nome do núcleo.
 * - `not_allowed`: recusa genérica da RLS (42501) sem mensagem conhecida.
 * - `not_allowed_or_missing`: 0 linhas afetadas (sem permissão ou o item já não existe).
 * - `unknown`: nunca é exibida crua ao usuário.
 */
export type FinanceErrorKey =
  ServerCode | 'duplicate_household_name' | 'not_allowed' | 'not_allowed_or_missing' | 'unknown'

function isServerCode(value: string): value is ServerCode {
  return SERVER_CODES.some((code) => code === value)
}

export function parseFinanceError(
  error: { message?: string | undefined; code?: string | undefined } | null | undefined,
): FinanceErrorKey {
  const message = error?.message?.trim() ?? ''
  if (isServerCode(message)) return message
  if (error?.code === '23505') return 'duplicate_household_name'
  if (error?.code === '42501') return 'not_allowed'
  return 'unknown'
}

const CODE_MESSAGES: Record<Exclude<FinanceErrorKey, 'unknown'>, string> = {
  not_authenticated: 'Sua sessão expirou. Entre de novo para continuar.',
  not_trip_editor:
    'Só o dono e os editores da viagem podem fazer esta alteração. Peça ao dono para ajustar seu papel.',
  invalid_amount: 'O valor é inválido. Informe um valor maior que zero.',
  invalid_description: 'A descrição é inválida. Informe um texto curto, sem deixar em branco.',
  invalid_category: 'A categoria é inválida. Escolha uma das opções da lista.',
  invalid_spent_on:
    'A data da despesa está fora do período permitido (até 1 ano antes do início ou depois do fim da viagem).',
  invalid_split_mode: 'O modo de divisão é inválido. Escolha igual, por valor ou por cotas.',
  invalid_splits: 'A divisão é inválida. Escolha ao menos uma pessoa para dividir a despesa.',
  invalid_split_amount: 'Alguma parte da divisão tem valor inválido. Confira os valores.',
  invalid_split_shares: 'Alguma cota é inválida. Use números inteiros de 1 a 1000.',
  duplicate_split_user: 'Uma pessoa aparece mais de uma vez na divisão. Deixe cada uma só uma vez.',
  expense_not_found: 'Esta despesa não existe mais. Atualize a página para ver a lista atual.',
  paid_by_not_member: 'Quem pagou não faz mais parte da viagem. Escolha outra pessoa.',
  split_user_not_member:
    'Alguém na divisão não faz mais parte da viagem. Atualize a página e refaça a divisão.',
  split_sum_mismatch: 'A soma das partes não é igual ao valor total. Confira a divisão.',
  split_not_equal:
    'Na divisão igual, as partes não podem diferir em mais de 1 centavo. Refaça a divisão.',
  household_full: 'Este casal já tem duas pessoas. Tire alguém dele antes de adicionar outra.',
  invalid_paid_at:
    'A data do acerto está fora do período permitido (até 1 ano antes do início ou depois do fim da viagem).',
  expense_splits_inconsistent:
    'As partes não fecham com o valor da despesa. Confira a divisão e tente de novo.',
  member_has_finance:
    'Esta pessoa tem despesas, partes ou acertos nesta viagem (ou é de um grupo com despesa paga em conta conjunta). Edite ou apague esses lançamentos antes.',
  household_not_found:
    'O grupo que pagou não existe mais nesta viagem. Atualize a página e escolha quem pagou de novo.',
  paid_by_not_in_household:
    'Quem pagou precisa ser uma pessoa do grupo da conta conjunta. Escolha quem pagou de novo.',
  household_has_joint_expenses:
    'Este grupo tem despesas pagas em conta conjunta, então sua composição está travada. Edite essas despesas para pagamento individual ou apague-as antes de mudar ou apagar o grupo.',
  role_change_not_allowed: 'Só o dono da viagem pode mudar papéis.',
  too_many_expenses:
    'Esta viagem chegou ao limite de 1000 despesas. Apague despesas antigas para registrar novas.',
  too_many_settlements:
    'Esta viagem chegou ao limite de 1000 pagamentos registrados. Apague pagamentos antigos para registrar novos.',
  too_many_settlements_by_user:
    'Você já registrou 200 pagamentos nesta viagem, o máximo por pessoa. Apague pagamentos antigos para registrar novos.',
  currency_locked:
    'Não é possível trocar a moeda depois de registrar despesas ou pagamentos nesta viagem.',
  too_many_households:
    'Esta viagem chegou ao limite de 50 grupos. Apague um grupo para criar outro.',
  settlement_not_found:
    'Este pagamento não existe mais (foi apagado ou desfeito). Atualize a página para ver a lista atual.',
  not_settlement_recipient:
    'Só quem recebeu o pagamento pode confirmá-lo. Se essa pessoa saiu da viagem, o dono pode confirmar.',
  settlement_already_confirmed:
    'Este pagamento já foi confirmado. Atualize a página para ver os saldos atuais.',
  expense_already_saved:
    'Esta despesa já foi salva numa tentativa anterior. Volte ao financeiro para conferir e, se precisar, edite a despesa.',
  expense_id_conflict:
    'Não foi possível salvar esta despesa. Volte ao financeiro e registre-a de novo.',
  duplicate_household_name:
    'Já existe um grupo com este nome nesta viagem. Escolha um nome diferente.',
  not_allowed:
    'Você não tem permissão para fazer esta alteração. Atualize a página; seu papel pode ter mudado.',
  not_allowed_or_missing:
    'Não foi possível concluir: o item não existe mais ou você não tem permissão. Atualize a página e tente de novo.',
}

/**
 * Mensagem em pt-BR para uma escrita que falhou: a chave reconhecida tem prioridade;
 * senão diferencia rede de recusa genérica.
 */
export function financeErrorMessage(reason: FailureReason, key: FinanceErrorKey): string {
  if (key !== 'unknown') return CODE_MESSAGES[key]
  return reason === 'network'
    ? 'Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.'
    : 'O servidor recusou a alteração. Atualize a página e tente de novo.'
}
