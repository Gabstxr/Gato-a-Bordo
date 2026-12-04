/**
 * Endereço da Central de cobrança para este app (`VITE_BILLING_URL`), sem barra no fim, ou `null`
 * com a cobrança desligada: sem rota `/planos` e sem nenhum link para ela.
 */
export function billingUrl(): string | null {
  const value = import.meta.env.VITE_BILLING_URL?.trim().replace(/\/+$/, '')
  return value ? value : null
}
