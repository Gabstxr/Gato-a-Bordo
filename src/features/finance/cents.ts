/** Limites do banco (supabase/migrations/20261125000001_finance.sql). O motor os espelha. */
/** Teto de `amount_cents` de uma despesa, de uma parte e de um acerto. */
export const MAX_CENTS = 10 ** 12
/** Teto de `shares` por pessoa em `by_share`. */
export const MAX_SHARES = 1000
/** Máximo de partes (pessoas) por despesa, já depois de expandir os núcleos. */
export const MAX_SPLITS = 100
/** Máximo de pessoas fora do app numa despesa dividida igualmente (`expenses.extra_people`). */
export const MAX_EXTRA_PEOPLE = 50

/** Maior inteiro seguro como BigInt; definido aqui uma única vez para as somas acumuladas. */
export const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER)

export function isSafeBigInt(value: bigint): boolean {
  return value <= MAX_SAFE && value >= -MAX_SAFE
}

export type CentsCheck = 'ok' | 'invalid' | 'overflow'

function checkCents(value: number, min: number): CentsCheck {
  if (!Number.isInteger(value)) return 'invalid'
  if (value < min) return 'invalid'
  return value <= MAX_CENTS ? 'ok' : 'overflow'
}

/**
 * Valor em centavos que deve ser inteiro positivo (total de despesa, acerto).
 * `invalid`: não inteiro, NaN/Infinity, zero ou negativo. `overflow`: inteiro acima de MAX_CENTS.
 */
export function checkPositiveCents(value: number): CentsCheck {
  return checkCents(value, 1)
}

/** Como `checkPositiveCents`, mas aceita zero (parte de uma despesa: o banco aceita ≥ 0). */
export function checkNonNegativeCents(value: number): CentsCheck {
  return checkCents(value, 0)
}

/** Ordenação estável e determinística de ids (unidades de código, sem locale). */
export function compareIds(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}
