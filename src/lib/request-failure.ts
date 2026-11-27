/**
 * `network`: a requisição não chegou ao servidor (o resultado é incerto).
 * `server`: o servidor respondeu recusando (permissão, validação, erro interno).
 */
export type FailureReason = 'network' | 'server'

/** O PostgREST devolve status 0 quando o fetch falhou (sem resposta do servidor). */
export function failureReasonFromStatus(status: number): FailureReason {
  return status === 0 ? 'network' : 'server'
}

/**
 * A falha (ou algo na cadeia de `cause`) é de autenticação: status 401, código PGRST30x
 * (JWT ausente, expirado ou inválido) ou mensagem de JWT/sessão. Nunca deve ser engolida.
 */
export function isAuthFailure(error: unknown, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 4) return false
  if ('status' in error && error.status === 401) return true
  if ('code' in error && typeof error.code === 'string' && /^PGRST30[0-3]$/.test(error.code)) {
    return true
  }
  if ('message' in error && typeof error.message === 'string') {
    if (/jwt|invalid token|not authenticated|session.*(expired|missing)/i.test(error.message)) {
      return true
    }
  }
  return 'cause' in error && isAuthFailure(error.cause, depth + 1)
}
