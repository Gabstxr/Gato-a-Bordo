/** Limite padrão de linhas por resposta do PostgREST (`max-rows`). */
export const POSTGREST_MAX_ROWS = 1000

/**
 * Texto para a tela quando a leitura passou do limite. Honesto: não é problema de conexão e
 * tentar de novo não resolve sozinho; mostrar uma lista parcial daria totais errados.
 */
export const INCOMPLETE_DATA_MESSAGE =
  'Há mais registros do que conseguimos carregar de uma vez. Para não mostrar uma lista ou totais incompletos, não exibimos nada. Tentar de novo não resolve; fale com o suporte do Gato a Bordo.'

/** A leitura voltou cortada: usar o resultado daria totais e listas errados. */
export class IncompleteDataError extends Error {
  constructor(label: string) {
    super(`Dados incompletos: ${label} passou do limite de leitura`)
    this.name = 'IncompleteDataError'
  }
}

/**
 * Lança `IncompleteDataError` se a resposta foi truncada. Use com `select(cols, { count: 'exact' })`:
 * `count` maior que as linhas recebidas = corte. Sem `count` (não pedido), uma lista que chegou
 * exatamente no limite do PostgREST também é tratada como possivelmente cortada.
 */
export function assertComplete(
  result: { data: readonly unknown[]; count?: number | null | undefined },
  label: string,
): void {
  const received = result.data.length
  const truncated =
    typeof result.count === 'number' ? result.count > received : received >= POSTGREST_MAX_ROWS
  if (truncated) throw new IncompleteDataError(label)
}

export function isIncompleteDataError(error: unknown): error is IncompleteDataError {
  return error instanceof IncompleteDataError
}
