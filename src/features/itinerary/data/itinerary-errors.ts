import type { FailureReason } from '@/lib/request-failure'

/** Limite de itens por viagem (igual ao do banco: `too_many_itinerary_items`). */
export const MAX_ITINERARY_ITEMS_PER_TRIP = 1000

/**
 * Chave de erro das escritas do roteiro.
 * - `day_out_of_trip`: o dia está fora das datas da viagem.
 * - `too_many_items`: a viagem já tem 1000 itens.
 * - `reorder_mismatch`: o dia mudou enquanto a pessoa reordenava.
 * - `place_missing`: o lugar escolhido foi apagado (FK 23503).
 * - `invalid_data`: algum limite de tamanho ou de horário foi recusado (23514).
 * - `conflict`: deadlock (40P01) ou falha de serialização (40001): outra pessoa alterou ao mesmo tempo.
 * - `not_allowed`: recusa da RLS, do GRANT ou da RPC (42501).
 * - `not_allowed_or_missing`: 0 linhas afetadas (sem permissão ou o item já não existe).
 * - `unknown`: nunca é exibida crua ao usuário.
 */
export type ItineraryErrorKey =
  | 'day_out_of_trip'
  | 'too_many_items'
  | 'reorder_mismatch'
  | 'place_missing'
  | 'invalid_data'
  | 'conflict'
  | 'not_allowed'
  | 'not_allowed_or_missing'
  | 'unknown'

export function parseItineraryError(
  error: { message?: string | undefined; code?: string | undefined } | null | undefined,
): ItineraryErrorKey {
  const message = error?.message?.trim() ?? ''
  if (message === 'itinerary_day_out_of_trip') return 'day_out_of_trip'
  if (message === 'too_many_itinerary_items') return 'too_many_items'
  if (message === 'itinerary_reorder_mismatch') return 'reorder_mismatch'
  if (message === 'not_allowed' || message === 'not_authenticated') return 'not_allowed'
  if (message === 'itinerary_immutable_field') return 'not_allowed'
  if (error?.code === '23503' && message.includes('itinerary_items_place_fkey')) {
    return 'place_missing'
  }
  if (error?.code === '40P01' || error?.code === '40001') return 'conflict'
  if (error?.code === '23514') return 'invalid_data'
  if (error?.code === '42501') return 'not_allowed'
  return 'unknown'
}

const CODE_MESSAGES: Record<Exclude<ItineraryErrorKey, 'unknown'>, string> = {
  day_out_of_trip: 'Escolha um dia dentro das datas da viagem.',
  too_many_items: `Esta viagem já tem ${String(MAX_ITINERARY_ITEMS_PER_TRIP)} itens no roteiro, que é o limite. Apague algum para adicionar outro.`,
  reorder_mismatch: 'O dia mudou enquanto você reordenava; confira e tente de novo.',
  place_missing: 'O lugar escolhido não existe mais.',
  invalid_data:
    'Algum campo passou do tamanho permitido ou tem horário inválido. Confira os dados e tente de novo.',
  conflict: 'Outra pessoa alterou o roteiro ao mesmo tempo; tente de novo.',
  not_allowed:
    'Você não tem permissão para alterar o roteiro. Atualize a página; seu papel pode ter mudado.',
  not_allowed_or_missing:
    'Não foi possível concluir: o item não existe mais ou você não tem permissão. Atualize a página e tente de novo.',
}

/** Mensagem em pt-BR para uma escrita que falhou; a chave reconhecida vence, senão rede x recusa. */
export function itineraryErrorMessage(reason: FailureReason, key: ItineraryErrorKey): string {
  if (key !== 'unknown') return CODE_MESSAGES[key]
  return reason === 'network'
    ? 'Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.'
    : 'O servidor recusou a alteração. Atualize a página e tente de novo.'
}
