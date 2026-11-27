import { reportError } from '@/lib/report-error'

import type { RealtimeChannelLike, RealtimeClientLike } from './realtime-client'
import { emitTripChange } from './trip-change-bus'

export type RealtimeStatus = 'connecting' | 'live' | 'reconnecting'

/** Aba escondida por tanto tempo (ou mais) recarrega tudo ao voltar. */
export const HIDDEN_RELOAD_AFTER_MS = 30_000

type Entry = {
  refs: number
  status: RealtimeStatus
  statusListeners: Set<(status: RealtimeStatus) => void>
  dispose: () => void
}

const registry = new WeakMap<object, Map<string, Entry>>()

/** O payload do broadcast é `{ table, op }`, sem dados; só `table` é usado, e validado. */
function tableOf(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null || !('table' in payload)) return null
  return typeof payload.table === 'string' ? payload.table : null
}

/** Espera entre tentativas de reabrir um canal fechado: 1 s, 2 s, 4 s... até 30 s. */
export const RECONNECT_BASE_MS = 1000
export const RECONNECT_MAX_MS = 30_000

/**
 * Remoções de canal ainda em andamento, por conexão e viagem. O supabase-js reaproveita um canal
 * do mesmo tópico que ainda esteja saindo; reabrir só depois da remoção evita receber de volta
 * um canal já fechado.
 */
const pendingRemovals = new WeakMap<object, Map<string, Promise<unknown>>>()

function removeChannel(key: object, tripId: string, channel: RealtimeChannelLike): void {
  let byTrip = pendingRemovals.get(key)
  if (!byTrip) {
    byTrip = new Map()
    pendingRemovals.set(key, byTrip)
  }
  const map = byTrip
  const removal: Promise<unknown> = channel
    .remove()
    .catch((error: unknown) => {
      reportError(error, 'realtime:remove')
    })
    .finally(() => {
      if (map.get(tripId) === removal) map.delete(tripId)
    })
  map.set(tripId, removal)
}

function start(
  key: object,
  realtime: RealtimeClientLike,
  tripId: string,
  setStatus: (s: RealtimeStatus) => void,
) {
  let disposed = false
  let channel: RealtimeChannelLike | null = null
  let dropped = false
  let attempt = 0
  let hiddenAt: number | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      return
    }
    const wasHiddenFor = hiddenAt === null ? 0 : Date.now() - hiddenAt
    hiddenAt = null
    if (wasHiddenFor >= HIDDEN_RELOAD_AFTER_MS) emitTripChange(tripId, null)
  }
  document.addEventListener('visibilitychange', onVisibility)

  // O supabase-js já chama realtime.setAuth() em SIGNED_IN/TOKEN_REFRESHED; mantemos esta
  // renovação explícita como garantia (é barata e idempotente) caso esse comportamento mude.
  // Fora do callback do Auth, para não travar o cliente com chamadas dentro dele.
  let tokenTimer: ReturnType<typeof setTimeout> | null = null
  const stopTokenWatch = realtime.onTokenChange(() => {
    if (tokenTimer !== null) clearTimeout(tokenTimer)
    tokenTimer = setTimeout(() => {
      realtime.authenticate().catch((error: unknown) => {
        reportError(error, 'realtime:token')
      })
    }, 0)
  })

  const scheduleReconnect = () => {
    if (disposed || reconnectTimer !== null) return
    const delay = Math.min(RECONNECT_BASE_MS * 2 ** attempt, RECONNECT_MAX_MS)
    attempt += 1
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      void connect()
    }, delay)
  }

  const connect = async () => {
    try {
      await pendingRemovals.get(key)?.get(tripId)
      await realtime.authenticate()
    } catch (error) {
      // Segue para assinar: sem token o canal privado falha e o cliente tenta de novo.
      reportError(error, 'realtime:auth')
    }
    if (disposed) return
    const opened = realtime.openChannel(tripId)
    channel = opened
    opened.onChange((payload) => {
      if (channel !== opened) return
      const table = tableOf(payload)
      if (table !== null) emitTripChange(tripId, table)
    })
    opened.subscribe((status) => {
      // Ignora o que vem de um canal já descartado (ou de depois do dispose).
      if (disposed || channel !== opened) return
      if (status === 'SUBSCRIBED') {
        attempt = 0
        setStatus('live')
        // Voltou depois de uma queda: pode ter perdido mudanças.
        if (dropped) emitTripChange(tripId, null)
        dropped = false
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        // O cliente religa sozinho; ao voltar a SUBSCRIBED, recarregamos.
        dropped = true
        setStatus('reconnecting')
      } else if (status === 'CLOSED') {
        // CLOSED é terminal no realtime-js (não religa): descarta o canal, e reabre com espera.
        dropped = true
        setStatus('reconnecting')
        channel = null
        removeChannel(key, tripId, opened)
        scheduleReconnect()
      }
    })
  }
  void connect()

  return () => {
    disposed = true
    document.removeEventListener('visibilitychange', onVisibility)
    stopTokenWatch()
    if (tokenTimer !== null) clearTimeout(tokenTimer)
    if (reconnectTimer !== null) clearTimeout(reconnectTimer)
    if (channel) removeChannel(key, tripId, channel)
    channel = null
  }
}

/**
 * Abre (ou reaproveita) o canal da viagem, com contagem de referências: o último `release`
 * remove o canal. `key` identifica a conexão (o cliente Supabase) e `onStatus` recebe o status
 * atual na hora e a cada mudança.
 */
export function acquireTripChannel(
  key: object,
  realtime: RealtimeClientLike,
  tripId: string,
  onStatus: (status: RealtimeStatus) => void,
): () => void {
  let byTrip = registry.get(key)
  if (!byTrip) {
    byTrip = new Map()
    registry.set(key, byTrip)
  }
  let entry = byTrip.get(tripId)
  if (!entry) {
    const created: Entry = {
      refs: 0,
      status: 'connecting',
      statusListeners: new Set(),
      dispose: () => undefined,
    }
    created.dispose = start(key, realtime, tripId, (status) => {
      created.status = status
      for (const listener of created.statusListeners) listener(status)
    })
    byTrip.set(tripId, created)
    entry = created
  }
  entry.refs += 1
  entry.statusListeners.add(onStatus)
  onStatus(entry.status)

  const owned = entry
  const map = byTrip
  let released = false
  return () => {
    if (released) return
    released = true
    owned.statusListeners.delete(onStatus)
    owned.refs -= 1
    if (owned.refs > 0) return
    if (map.get(tripId) === owned) map.delete(tripId)
    owned.dispose()
  }
}
