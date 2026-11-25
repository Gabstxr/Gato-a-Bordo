export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E }

export function ok<T>(value: T): { readonly ok: true; readonly value: T } {
  return { ok: true, value }
}

export function err<E>(error: E): { readonly ok: false; readonly error: E } {
  return { ok: false, error }
}

/**
 * Para invariantes que o próprio motor já garantiu (ex.: chave que acabou de ser inserida).
 * Se falhar é bug do motor, não erro de domínio: lança em vez de seguir com dado errado.
 */
export function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Erro interno do motor financeiro: ${what}`)
  return value
}
