/**
 * Cancela a renovação na Central de cobrança antes de apagar a conta, com o login da própria
 * pessoa. Sem isso, ela continuaria sendo cobrada depois de excluir a conta. Quem nunca assinou
 * também recebe 200 da Central.
 */
const TIMEOUT_MS = 20_000

export function createCancelSubscription(
  /** Endereço da Central para este app (BILLING_URL), ou undefined com a cobrança desligada. */
  billingUrl: string | undefined,
  fetchFn: typeof fetch = fetch,
): (accessToken: string) => Promise<void> {
  return async (accessToken) => {
    if (!billingUrl) return
    const response = await fetchFn(`${billingUrl.replace(/\/+$/, '')}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: '{}',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status !== 200) throw new Error(`Central respondeu ${response.status}`)
  }
}
