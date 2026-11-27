import { vi } from 'vitest'

import type {
  RealtimeChannelLike,
  RealtimeClientLike,
} from '@/features/trips/realtime/realtime-client'

/** Um canal falso: guarda os callbacks e deixa o teste disparar mensagens e status. */
export class FakeChannel implements RealtimeChannelLike {
  removed = false
  /** CLOSED é terminal, como no realtime-js: depois dele o canal não emite mais nada. */
  closed = false
  /** A remoção começou e ainda não terminou. */
  removing = false
  private changeCallback: ((payload: unknown) => void) | null = null
  private statusCallback: ((status: string) => void) | null = null

  readonly topic: string

  private readonly gate: () => Promise<void> | null

  constructor(topic: string, gate: () => Promise<void> | null) {
    this.topic = topic
    this.gate = gate
  }

  onChange(callback: (payload: unknown) => void) {
    this.changeCallback = callback
  }

  subscribe(callback: (status: string) => void) {
    this.statusCallback = callback
  }

  remove() {
    this.removed = true
    this.removing = true
    return (this.gate() ?? Promise.resolve()).then(() => {
      this.removing = false
      return 'ok'
    })
  }

  /** Simula um broadcast `change` do servidor. */
  emitChange(payload: unknown) {
    this.changeCallback?.(payload)
  }

  /** Simula uma mudança de status do canal (SUBSCRIBED, CHANNEL_ERROR, ...). */
  emitStatus(status: string) {
    if (this.closed) return
    if (status === 'CLOSED') this.closed = true
    this.statusCallback?.(status)
  }
}

/** Cliente Realtime falso: registra os canais abertos e as autenticações. */
export function createFakeRealtime() {
  const channels: FakeChannel[] = []
  const tokenListeners = new Set<() => void>()
  const order: string[] = []
  let gate: Promise<void> | null = null
  let openGate: (() => void) | null = null
  /** Tópicos abertos enquanto um canal do mesmo tópico ainda estava sendo removido. */
  const openedWhileRemoving: string[] = []
  const authenticate = vi.fn(() => {
    order.push('authenticate')
    return Promise.resolve()
  })

  const client: RealtimeClientLike = {
    openChannel(tripId) {
      order.push('open')
      const topic = `trip:${tripId}`
      if (channels.some((other) => other.topic === topic && other.removing)) {
        openedWhileRemoving.push(topic)
      }
      const channel = new FakeChannel(topic, () => gate)
      channels.push(channel)
      return channel
    },
    authenticate,
    onTokenChange(callback) {
      tokenListeners.add(callback)
      return () => {
        tokenListeners.delete(callback)
      }
    },
  }

  return {
    client,
    channels,
    authenticate,
    /** Ordem das chamadas ao cliente ("authenticate" e "open"). */
    order,
    openedWhileRemoving,
    /** A partir daqui, `remove()` só termina em `releaseRemovals()`. */
    holdRemovals: () => {
      gate = new Promise<void>((resolve) => {
        openGate = resolve
      })
    },
    releaseRemovals: () => {
      openGate?.()
      gate = null
    },
    /** Canais ainda abertos (não removidos). */
    open: () => channels.filter((channel) => !channel.removed),
    /** Simula SIGNED_IN / TOKEN_REFRESHED. */
    changeToken: () => {
      for (const listener of tokenListeners) listener()
    },
    tokenListenerCount: () => tokenListeners.size,
  }
}
