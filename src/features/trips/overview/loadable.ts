/** Estado de um bloco do painel: cada um trata carregando, erro e pronto (o vazio vem do dado). */
export type Loadable<T> =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void; error?: unknown }
  | { status: 'ready'; data: T }

export function ready<T>(data: T): Loadable<T> {
  return { status: 'ready', data }
}

/** Aplica `select` ao dado pronto; carregando e erro passam adiante. */
export function mapLoadable<T, U>(state: Loadable<T>, select: (data: T) => U): Loadable<U> {
  return state.status === 'ready' ? ready(select(state.data)) : state
}
