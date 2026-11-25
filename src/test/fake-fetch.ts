import { vi } from 'vitest'

export interface FakeRoute {
  method: string
  /** Trecho do caminho da URL (ex.: '/rest/v1/trips'). */
  path: string
  /** Resposta; `'network-error'` simula falha de rede (fetch rejeita). */
  respond: { status: number; body?: unknown; headers?: Record<string, string> } | 'network-error'
}

/**
 * `fetch` falso para o cliente Supabase: responde conforme a primeira rota que casar
 * (método + trecho do caminho) e registra as chamadas. Rota não prevista = 500.
 */
export function fakeFetch(routes: readonly FakeRoute[]) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const route = routes.find((item) => item.method === method && url.pathname.includes(item.path))
    if (!route) return Response.json({ message: 'rota não prevista no teste' }, { status: 500 })
    if (route.respond === 'network-error') throw new TypeError('Failed to fetch')
    const { status, body, headers } = route.respond
    return status === 204 || body === undefined
      ? new Response(null, { status, ...(headers ? { headers } : {}) })
      : Response.json(body, { status, ...(headers ? { headers } : {}) })
  })
}

/** Chamadas registradas no formato "MÉTODO caminho". */
export function calledRoutes(fetchMock: ReturnType<typeof fakeFetch>): string[] {
  return fetchMock.mock.calls.map(([input, init]) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    return `${method} ${decodeURIComponent(url.pathname)}`
  })
}
