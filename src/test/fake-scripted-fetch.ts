import { vi } from 'vitest'

export interface ScriptedCall {
  method: string
  /** Caminho da URL, já decodificado (ex.: '/rest/v1/journal_entries'). */
  path: string
  /** Query string decodificada (ex.: 'id=eq.e1&select=*'); vazia sem query. */
  search: string
  /** Corpo JSON, quando a requisição tem um; `undefined` para FormData (upload) e sem corpo. */
  json: unknown
}

export type ScriptedReply = { status: number; body?: unknown } | 'network-error' | undefined

/**
 * `fetch` falso com resposta decidida por uma função (ao contrário de `fakeFetch`, que tem rotas
 * fixas): permite responder diferente a cada chamada. Devolver `undefined` = 500 "não previsto".
 */
export function scriptedFetch(reply: (call: ScriptedCall) => ScriptedReply) {
  const calls: ScriptedCall[] = []
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    let json: unknown
    if (typeof init?.body === 'string') {
      try {
        json = JSON.parse(init.body)
      } catch {
        json = undefined
      }
    }
    const call: ScriptedCall = {
      method,
      path: decodeURIComponent(url.pathname),
      search: decodeURIComponent(url.search.replace(/^\?/, '')),
      json,
    }
    calls.push(call)
    const result = reply(call)
    if (result === 'network-error') throw new TypeError('Failed to fetch')
    if (result === undefined) {
      return Response.json({ message: 'chamada não prevista no teste' }, { status: 500 })
    }
    return result.status === 204 || result.body === undefined
      ? new Response(null, { status: result.status })
      : Response.json(result.body, { status: result.status })
  })
  return {
    fetch: mock,
    calls,
    /** "MÉTODO caminho" de cada chamada, na ordem. */
    routes: () => calls.map((call) => `${call.method} ${call.path}`),
  }
}
