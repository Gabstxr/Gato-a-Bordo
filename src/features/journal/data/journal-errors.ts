import type { FailureReason } from '@/lib/request-failure'

/** Limite de entradas por viagem (igual ao do banco: `too_many_journal_entries`). */
export const MAX_JOURNAL_ENTRIES_PER_TRIP = 1000

/**
 * Chave de erro das escritas do diário.
 * - `day_out_of_window`: o dia está fora de início − 1 ano .. fim + 1 ano.
 * - `too_many_entries`: a viagem já tem 1000 entradas.
 * - `invalid_photo_path`: o banco recusou o caminho de uma foto.
 * - `invalid_data`: título, texto ou número de fotos fora dos limites (23514).
 * - `already_created`: 23505 em `journal_entries_pkey`; reenvio da mesma criação (não é erro).
 * - `not_allowed`: recusa da RLS ou do GRANT (42501) e `journal_immutable_field`.
 * - `not_allowed_or_missing`: 0 linhas afetadas (sem permissão ou a entrada já não existe).
 * - `unknown`: nunca é exibida crua ao usuário.
 */
export type JournalErrorKey =
  | 'day_out_of_window'
  | 'too_many_entries'
  | 'invalid_photo_path'
  | 'invalid_data'
  | 'already_created'
  | 'not_allowed'
  | 'not_allowed_or_missing'
  | 'unknown'

export function parseJournalError(
  error: { message?: string | undefined; code?: string | undefined } | null | undefined,
): JournalErrorKey {
  const message = error?.message?.trim() ?? ''
  if (message === 'journal_day_out_of_window') return 'day_out_of_window'
  if (message === 'too_many_journal_entries') return 'too_many_entries'
  if (message === 'journal_invalid_photo_path') return 'invalid_photo_path'
  if (message === 'journal_immutable_field') return 'not_allowed'
  if (error?.code === '23505' && message.includes('journal_entries_pkey')) return 'already_created'
  if (error?.code === '23514') return 'invalid_data'
  if (error?.code === '42501') return 'not_allowed'
  return 'unknown'
}

const CODE_MESSAGES: Record<Exclude<JournalErrorKey, 'unknown'>, string> = {
  day_out_of_window: 'Escolha um dia até um ano antes do início ou um ano depois do fim da viagem.',
  too_many_entries: `Esta viagem já tem ${String(MAX_JOURNAL_ENTRIES_PER_TRIP)} entradas no diário, que é o limite. Apague alguma para escrever outra.`,
  invalid_photo_path:
    'Não foi possível anexar uma das fotos. Remova-a e envie de novo, ou salve sem ela.',
  invalid_data:
    'O título, o texto ou o número de fotos passou do limite. Confira os dados e tente de novo.',
  already_created: 'Esta entrada já foi criada.',
  not_allowed:
    'Você não tem permissão para fazer esta alteração. Atualize a página; seu papel pode ter mudado.',
  not_allowed_or_missing:
    'Não foi possível concluir: a entrada não existe mais ou você não tem permissão. Atualize a página e tente de novo.',
}

/** Mensagem em pt-BR para uma escrita que falhou; a chave reconhecida vence, senão rede x recusa. */
export function journalErrorMessage(reason: FailureReason, key: JournalErrorKey): string {
  if (key !== 'unknown') return CODE_MESSAGES[key]
  return reason === 'network'
    ? 'Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.'
    : 'O servidor recusou a alteração. Atualize a página e tente de novo.'
}
