/**
 * Dinheiro em centavos (inteiros). Conversões feitas por string, sem aritmética de ponto
 * flutuante; a divisão por 100 acontece só na formatação para exibição.
 */

/** "1234", "1234,5", "1234,56" */
const PLAIN_PATTERN = /^(\d+)(?:,(\d{1,2}))?$/
/** "1.234", "1.234,56", "12.345.678,9" */
const GROUPED_PATTERN = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/

/**
 * Converte um valor digitado em pt-BR para centavos.
 * Aceita vírgula decimal (até 2 casas) e ponto como separador de milhar.
 * Retorna `null` para vazio, negativo, letras, mais de 2 casas ou valor grande demais.
 *
 * @example parseMoneyToCents('1.234,56') // 123456
 */
export function parseMoneyToCents(input: string): number | null {
  const value = input.trim()
  const match = PLAIN_PATTERN.exec(value) ?? GROUPED_PATTERN.exec(value)
  if (!match) return null

  const integerPart = (match[1] ?? '').replaceAll('.', '')
  const fractionPart = (match[2] ?? '').padEnd(2, '0')
  const cents = Number(`${integerPart}${fractionPart}`)
  return Number.isSafeInteger(cents) ? cents : null
}

const formatters = new Map<string, Intl.NumberFormat>()

function currencyFormatter(currency: string, forceCents = false): Intl.NumberFormat | null {
  const key = forceCents ? `${currency}:cents` : currency
  const cached = formatters.get(key)
  if (cached) return cached
  try {
    const formatter = new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency,
      ...(forceCents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}),
    })
    formatters.set(key, formatter)
    return formatter
  } catch {
    // Código de moeda que o Intl não reconhece.
    return null
  }
}

/**
 * Casas decimais usadas pela moeda (ISO 4217, via Intl): 2 para BRL/USD, 0 para CLP.
 * Moedas desconhecidas pelo Intl contam como 2.
 */
export function currencyFractionDigits(currency: string): number {
  return currencyFormatter(currency)?.resolvedOptions().maximumFractionDigits ?? 2
}

/**
 * Formata centavos na moeda ISO 4217 indicada. Ex.: `formatCents(123456, 'BRL')` → "R$ 1.234,56".
 * O armazenamento é sempre em centavos (×100), inclusive em moedas sem casas decimais (CLP):
 * `formatCents(150000, 'CLP')` → "CLP 1.500". Se um valor dessas moedas tiver centavos, eles
 * aparecem em vez de serem arredondados em silêncio.
 */
export function formatCents(cents: number, currency: string): string {
  const hasHiddenCents = cents % 100 !== 0 && currencyFractionDigits(currency) === 0
  const formatter = currencyFormatter(currency, hasHiddenCents)
  if (formatter) return formatter.format(cents / 100)
  const fallback = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${currency} ${fallback.format(cents / 100)}`
}

/**
 * Centavos no formato que `parseMoneyToCents` aceita, sem separador de milhar, para preencher
 * campos de edição ("123456" -> "1234,56"). Só para valores não negativos.
 */
export function centsToInput(cents: number): string {
  const whole = Math.trunc(cents / 100)
  const fraction = String(cents % 100).padStart(2, '0')
  return `${String(whole)},${fraction}`
}
