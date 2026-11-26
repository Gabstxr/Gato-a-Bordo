import { reportError } from '@/lib/report-error'
import { failureReasonFromStatus, type FailureReason } from '@/lib/request-failure'

export interface RawWriteResult<T> {
  data: T | null
  error: { message?: string | undefined; code?: string | undefined } | null
  status: number
}

/** Chaves que o helper próprio produz, além das que `parseError` devolve. */
type BaseKey = 'not_allowed_or_missing' | 'unknown'

export type WriteFailure<K extends string> = { ok: false; reason: FailureReason; code: K }

/**
 * Executa uma escrita no Supabase e a converte num resultado tipado, sem lançar.
 * - `onData` converte a resposta no sucesso; devolver `null` (ex.: 0 linhas afetadas, a RLS
 *   filtrou tudo sem erro) vira `not_allowed_or_missing`.
 * - `parseError` traduz o erro do banco na chave de erro do módulo.
 * - Exceção (rede) vira `reason: 'network'` com `unknown`.
 */
export async function runWrite<T, R extends { ok: true }, K extends string>(
  context: string,
  write: () => PromiseLike<RawWriteResult<T>>,
  onData: (data: T) => R | null,
  parseError: (error: NonNullable<RawWriteResult<T>['error']>) => K,
): Promise<R | WriteFailure<K | BaseKey>> {
  try {
    const { data, error, status } = await write()
    if (error) {
      reportError(error, context)
      return { ok: false, reason: failureReasonFromStatus(status), code: parseError(error) }
    }
    const mapped = data === null ? null : onData(data)
    if (!mapped) {
      reportError(new Error('Nenhuma linha afetada'), context)
      return { ok: false, reason: 'server', code: 'not_allowed_or_missing' }
    }
    return mapped
  } catch (error) {
    reportError(error, context)
    return { ok: false, reason: 'network', code: 'unknown' }
  }
}
