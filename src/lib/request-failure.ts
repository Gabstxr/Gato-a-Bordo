/**
 * `network`: a requisição não chegou ao servidor (o resultado é incerto).
 * `server`: o servidor respondeu recusando (permissão, validação, erro interno).
 */
export type FailureReason = 'network' | 'server'

/** O PostgREST devolve status 0 quando o fetch falhou (sem resposta do servidor). */
export function failureReasonFromStatus(status: number): FailureReason {
  return status === 0 ? 'network' : 'server'
}
