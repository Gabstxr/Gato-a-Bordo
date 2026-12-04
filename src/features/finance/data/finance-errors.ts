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
  'invalid_extra_people',
] as const

type ServerCode = (typeof SERVER_CODES)[number]

/**
 * Chave de erro das escritas financeiras.
 * - `duplicate_household_name`: violação de unicidade (23505) do nome do núcleo.
 * - `household_name_required`: NOT NULL (23502) no nome do núcleo, só com o banco anterior à
 *   migration 20261204000001 (nome opcional).
 * - `not_allowed`: recusa genérica da RLS (42501) sem mensagem conhecida.
 * - `not_allowed_or_missing`: 0 linhas afetadas (sem permissão ou o item já não existe).
 * - `unknown`: nunca é exibida crua ao usuário.
 */
export type FinanceErrorKey =
  | ServerCode
  | 'duplicate_household_name'
  | 'household_name_required'
  | 'not_allowed'
  | 'not_allowed_or_missing'
  | 'unknown'

function isServerCode(value: string): value is ServerCode {
  return SERVER_CODES.some((code) => code === value)
}

export function parseFinanceError(
  error: { message?: string | undefined; code?: string | undefined } | null | undefined,
): FinanceErrorKey {
  const message = error?.message?.trim() ?? ''
  if (isServerCode(message)) return message
  if (error?.code === '23505') return 'duplicate_household_name'
  if (error?.code === '23502') return 'household_name_required'
  if (error?.code === '42501') return 'not_allowed'
  return 'unknown'
}

const CODE_MESSAGES: Record<Exclude<FinanceErrorKey, 'unknown'>, string> = {
  not_authenticated: 'Sua sessão expirou. Entre de novo para continuar.',
  not_trip_editor: 'Só o dono e os editores podem mudar isso. Peça ao dono para mudar seu papel.',
  invalid_amount: 'O valor é inválido. Digite um valor maior que zero.',
  invalid_description: 'A descrição é inválida. Escreva um texto curto.',
  invalid_category: 'A categoria é inválida. Escolha uma das opções da lista.',
  invalid_spent_on: 'Escolha uma data até 1 ano antes ou depois da viagem.',
  invalid_split_mode: 'O modo de divisão é inválido. Escolha igual, por valor ou por cotas.',
  invalid_splits: 'Escolha ao menos uma pessoa para dividir.',
  invalid_split_amount: 'Alguma parte da divisão tem valor inválido. Confira os valores.',
  invalid_split_shares: 'Alguma cota é inválida. Use números inteiros de 1 a 1000.',
  duplicate_split_user: 'Uma pessoa aparece duas vezes na divisão. Deixe só uma.',
  expense_not_found: 'Esta despesa não existe mais. Atualize a página.',
  paid_by_not_member: 'Quem pagou não faz mais parte da viagem. Escolha outra pessoa.',
  split_user_not_member: 'Alguém da divisão saiu da viagem. Atualize a página e divida de novo.',
  split_sum_mismatch: 'A soma das partes não é igual ao valor total. Confira a divisão.',
  split_not_equal: 'Na divisão igual, as partes só podem mudar 1 centavo. Divida de novo.',
  invalid_extra_people:
    'Pessoas fora do app: use um número de 0 a 50, e só na divisão igual. Confira e tente de novo.',
  household_full: 'Este casal já tem duas pessoas. Tire uma antes de pôr outra.',
  invalid_paid_at: 'Escolha uma data até 1 ano antes ou depois da viagem.',
  expense_splits_inconsistent: 'A soma das partes não bate com o valor. Confira a divisão.',
  member_has_finance:
    'Esta pessoa tem despesas ou pagamentos na viagem. Edite ou apague esses registros antes.',
  household_not_found:
    'Este casal/família não existe mais. Atualize a página e escolha quem pagou.',
  paid_by_not_in_household: 'Quem pagou precisa ser do casal/família da conta conjunta.',
  household_has_joint_expenses:
    'Este casal/família tem despesas na conta conjunta, então não pode mudar. Edite ou apague essas despesas antes.',
  role_change_not_allowed: 'Só o dono da viagem pode mudar papéis.',
  too_many_expenses:
    'A viagem chegou a 1000 despesas, o limite. Apague alguma para registrar outra.',
  too_many_settlements:
    'A viagem chegou a 1000 pagamentos, o limite. Apague algum para registrar outro.',
  too_many_settlements_by_user:
    'Você chegou a 200 pagamentos, o limite por pessoa. Apague algum para registrar outro.',
  currency_locked: 'A moeda não muda depois que a viagem tem despesas ou pagamentos.',
  too_many_households:
    'A viagem chegou a 50 casais/famílias, o limite. Apague um para criar outro.',
  settlement_not_found: 'Este pagamento não existe mais. Atualize a página.',
  not_settlement_recipient:
    'Só quem recebeu confirma. Se a pessoa saiu da viagem, o dono confirma.',
  settlement_already_confirmed: 'Este pagamento já foi confirmado. Atualize a página.',
  expense_already_saved:
    'Esta despesa já foi salva antes. Confira no Financeiro e edite se precisar.',
  expense_id_conflict: 'Não conseguimos salvar a despesa. Volte ao Financeiro e registre de novo.',
  duplicate_household_name: 'Já existe um casal/família com este nome. Escolha outro.',
  household_name_required: 'Dê um nome ao casal/família para salvar.',
  not_allowed: 'Você não tem permissão para isso. Atualize a página: seu papel pode ter mudado.',
  not_allowed_or_missing:
    'Não deu certo: o item sumiu ou você não tem permissão. Atualize a página.',
}

/**
 * Mensagem em pt-BR para uma escrita que falhou: a chave reconhecida tem prioridade;
 * senão diferencia rede de recusa genérica.
 */
export function financeErrorMessage(reason: FailureReason, key: FinanceErrorKey): string {
  if (key !== 'unknown') return CODE_MESSAGES[key]
  return reason === 'network'
    ? 'Sem conexão com o servidor. Confira sua internet e tente de novo.'
    : 'O servidor recusou a alteração. Atualize a página e tente de novo.'
}
