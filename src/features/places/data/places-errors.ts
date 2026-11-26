import type { FailureReason } from '@/lib/request-failure'

/** Limite de lugares por viagem (igual ao do banco: `too_many_places`). */
export const MAX_PLACES_PER_TRIP = 500

/**
 * Chave de erro das escritas de lugares.
 * - `place_already_saved`: `google_place_id` repetido na viagem (mensagem estável ou 23505).
 * - `too_many_places`: a viagem já tem 500 lugares.
 * - `invalid_data`: algum limite de tamanho ou de coordenadas foi recusado (23514).
 * - `not_allowed`: recusa da RLS ou do GRANT (42501) e `place_immutable_field`.
 * - `not_allowed_or_missing`: 0 linhas afetadas (sem permissão ou o lugar já não existe).
 * - `unknown`: nunca é exibida crua ao usuário.
 */
export type PlaceErrorKey =
  | 'place_already_saved'
  | 'too_many_places'
  | 'invalid_data'
  | 'not_allowed'
  | 'not_allowed_or_missing'
  | 'unknown'

export function parsePlaceError(
  error: { message?: string | undefined; code?: string | undefined } | null | undefined,
): PlaceErrorKey {
  const message = error?.message?.trim() ?? ''
  if (message === 'place_already_saved') return 'place_already_saved'
  if (message === 'too_many_places') return 'too_many_places'
  if (message === 'place_immutable_field') return 'not_allowed'
  if (error?.code === '23505') return 'place_already_saved'
  if (error?.code === '23514') return 'invalid_data'
  if (error?.code === '42501') return 'not_allowed'
  return 'unknown'
}

const CODE_MESSAGES: Record<Exclude<PlaceErrorKey, 'unknown'>, string> = {
  place_already_saved: 'Esse lugar já está na lista.',
  too_many_places: `Esta viagem já tem ${String(MAX_PLACES_PER_TRIP)} lugares, que é o limite. Apague algum para adicionar outro.`,
  invalid_data: 'Algum campo passou do tamanho permitido. Confira os dados e tente de novo.',
  not_allowed:
    'Você não tem permissão para fazer esta alteração. Atualize a página; seu papel pode ter mudado.',
  not_allowed_or_missing:
    'Não foi possível concluir: o lugar não existe mais ou você não tem permissão. Atualize a página e tente de novo.',
}

/** Mensagem em pt-BR para uma escrita que falhou; a chave reconhecida vence, senão rede x recusa. */
export function placeErrorMessage(reason: FailureReason, key: PlaceErrorKey): string {
  if (key !== 'unknown') return CODE_MESSAGES[key]
  return reason === 'network'
    ? 'Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.'
    : 'O servidor recusou a alteração. Atualize a página e tente de novo.'
}
