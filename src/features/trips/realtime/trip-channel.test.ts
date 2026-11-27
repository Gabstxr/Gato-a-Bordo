import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createFakeRealtime } from '@/test/fake-realtime'

import { COALESCE_MS, subscribeTripTables } from './trip-change-bus'
import {
  acquireTripChannel,
  HIDDEN_RELOAD_AFTER_MS,
  RECONNECT_BASE_MS,
  RECONNECT_MAX_MS,
  type RealtimeStatus,
} from './trip-channel'

const TRIP = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'

/** Deixa as promessas pendentes (autenticação) terminarem. */
async function flush() {
  await vi.advanceTimersByTimeAsync(0)
}

function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  setVisibility('visible')
  vi.useRealTimers()
})

describe('acquireTripChannel', () => {
  it('autentica antes de assinar o canal trip:<id>', async () => {
    const fake = createFakeRealtime()
    const release = acquireTripChannel({}, fake.client, TRIP, () => undefined)
    await flush()
    expect(fake.order).toEqual(['authenticate', 'open'])
    expect(fake.channels.map((channel) => channel.topic)).toEqual([`trip:${TRIP}`])
    release()
  })

  it('uma assinatura por viagem, mesmo com vários consumidores (contagem de referências)', async () => {
    const fake = createFakeRealtime()
    const key = {}
    const releaseA = acquireTripChannel(key, fake.client, TRIP, () => undefined)
    const releaseB = acquireTripChannel(key, fake.client, TRIP, () => undefined)
    await flush()
    expect(fake.channels).toHaveLength(1)

    releaseA()
    expect(fake.open()).toHaveLength(1)
    releaseB()
    expect(fake.open()).toHaveLength(0)
  })

  it('remove o canal e as escutas ao soltar, e é idempotente', async () => {
    const fake = createFakeRealtime()
    const release = acquireTripChannel({}, fake.client, TRIP, () => undefined)
    await flush()
    expect(fake.tokenListenerCount()).toBe(1)
    release()
    release()
    expect(fake.channels[0]?.removed).toBe(true)
    expect(fake.tokenListenerCount()).toBe(0)
  })

  it('StrictMode (abrir, soltar, abrir) não vaza canais', async () => {
    const fake = createFakeRealtime()
    const key = {}
    const first = acquireTripChannel(key, fake.client, TRIP, () => undefined)
    first()
    const second = acquireTripChannel(key, fake.client, TRIP, () => undefined)
    await flush()
    expect(fake.open()).toHaveLength(1)
    second()
    await flush()
    expect(fake.open()).toHaveLength(0)
  })

  it('soltar antes da autenticação terminar não abre canal', async () => {
    const fake = createFakeRealtime()
    const release = acquireTripChannel({}, fake.client, TRIP, () => undefined)
    release()
    await flush()
    expect(fake.channels).toHaveLength(0)
  })

  it('publica o status: conectando, ao vivo, reconectando', async () => {
    const fake = createFakeRealtime()
    const seen: RealtimeStatus[] = []
    const release = acquireTripChannel({}, fake.client, TRIP, (status) => seen.push(status))
    await flush()
    const channel = fake.channels[0]
    channel?.emitStatus('SUBSCRIBED')
    channel?.emitStatus('CHANNEL_ERROR')
    expect(seen).toEqual(['connecting', 'live', 'reconnecting'])
    release()
  })

  it('mudança numa tabela chega só a quem escuta aquela tabela', async () => {
    const fake = createFakeRealtime()
    const release = acquireTripChannel({}, fake.client, TRIP, () => undefined)
    await flush()
    const expenses = vi.fn()
    const places = vi.fn()
    const offExpenses = subscribeTripTables(TRIP, ['expenses'], expenses)
    const offPlaces = subscribeTripTables(TRIP, ['trip_places'], places)

    fake.channels[0]?.emitChange({ table: 'expenses', op: 'UPDATE' })
    await vi.advanceTimersByTimeAsync(COALESCE_MS)

    expect(expenses).toHaveBeenCalledTimes(1)
    expect(places).not.toHaveBeenCalled()
    offExpenses()
    offPlaces()
    release()
  })

  it('payload inesperado é ignorado', async () => {
    const fake = createFakeRealtime()
    const release = acquireTripChannel({}, fake.client, TRIP, () => undefined)
    await flush()
    const callback = vi.fn()
    const off = subscribeTripTables(TRIP, ['expenses'], callback)
    fake.channels[0]?.emitChange(null)
    fake.channels[0]?.emitChange({ table: 42 })
    fake.channels[0]?.emitChange('expenses')
    await vi.advanceTimersByTimeAsync(COALESCE_MS)
    expect(callback).not.toHaveBeenCalled()
    off()
    release()
  })

  it('reconectar (SUBSCRIBED depois de erro ou timeout) recarrega tudo', async () => {
    const fake = createFakeRealtime()
    const release = acquireTripChannel({}, fake.client, TRIP, () => undefined)
    await flush()
    const callback = vi.fn()
    const off = subscribeTripTables(TRIP, ['expenses'], callback)
    const channel = fake.channels[0]

    channel?.emitStatus('SUBSCRIBED')
    await vi.advanceTimersByTimeAsync(COALESCE_MS)
    expect(callback).not.toHaveBeenCalled() // primeira conexão: nada a recuperar

    for (const status of ['CHANNEL_ERROR', 'TIMED_OUT']) {
      callback.mockClear()
      channel?.emitStatus(status)
      channel?.emitStatus('SUBSCRIBED')
      await vi.advanceTimersByTimeAsync(COALESCE_MS)
      expect(callback).toHaveBeenCalledTimes(1)
    }
    off()
    release()
  })

  it('aba que volta depois de um tempo recarrega; depois de pouco, não', async () => {
    const fake = createFakeRealtime()
    const release = acquireTripChannel({}, fake.client, TRIP, () => undefined)
    await flush()
    const callback = vi.fn()
    const off = subscribeTripTables(TRIP, ['expenses'], callback)

    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(5_000)
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(COALESCE_MS)
    expect(callback).not.toHaveBeenCalled()

    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(HIDDEN_RELOAD_AFTER_MS)
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(COALESCE_MS)
    expect(callback).toHaveBeenCalledTimes(1)
    off()
    release()
  })

  it('renova a autenticação quando o token muda', async () => {
    const fake = createFakeRealtime()
    const release = acquireTripChannel({}, fake.client, TRIP, () => undefined)
    await flush()
    expect(fake.authenticate).toHaveBeenCalledTimes(1)
    fake.changeToken()
    await flush()
    expect(fake.authenticate).toHaveBeenCalledTimes(2)
    release()
  })

  it('CLOSED é terminal: remove o canal, reautentica e reabre com espera, recarregando ao voltar', async () => {
    const fake = createFakeRealtime()
    const seen: RealtimeStatus[] = []
    const release = acquireTripChannel({}, fake.client, TRIP, (status) => seen.push(status))
    await flush()
    const callback = vi.fn()
    const off = subscribeTripTables(TRIP, ['expenses'], callback)
    fake.channels[0]?.emitStatus('SUBSCRIBED')

    fake.channels[0]?.emitStatus('CLOSED')
    await flush()
    expect(fake.channels[0]?.removed).toBe(true)
    expect(seen.at(-1)).toBe('reconnecting')
    expect(fake.channels).toHaveLength(1) // ainda esperando o intervalo

    await vi.advanceTimersByTimeAsync(RECONNECT_BASE_MS)
    expect(fake.channels).toHaveLength(2)
    expect(fake.authenticate).toHaveBeenCalledTimes(2)

    fake.channels[1]?.emitStatus('SUBSCRIBED')
    expect(seen.at(-1)).toBe('live')
    await vi.advanceTimersByTimeAsync(COALESCE_MS)
    expect(callback).toHaveBeenCalledTimes(1)
    off()
    release()
    expect(fake.open()).toHaveLength(0)
  })

  it('se o canal reaberto também fechar, a espera dobra até o teto', async () => {
    const fake = createFakeRealtime()
    const release = acquireTripChannel({}, fake.client, TRIP, () => undefined)
    await flush()
    fake.channels[0]?.emitStatus('CLOSED')
    await vi.advanceTimersByTimeAsync(RECONNECT_BASE_MS)
    expect(fake.channels).toHaveLength(2)

    fake.channels[1]?.emitStatus('CLOSED')
    await vi.advanceTimersByTimeAsync(RECONNECT_BASE_MS)
    expect(fake.channels).toHaveLength(2) // a segunda espera é maior
    await vi.advanceTimersByTimeAsync(RECONNECT_BASE_MS)
    expect(fake.channels).toHaveLength(3)

    for (let i = 0; i < 8; i += 1) {
      fake.channels.at(-1)?.emitStatus('CLOSED')
      await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS)
    }
    const count = fake.channels.length
    fake.channels.at(-1)?.emitStatus('CLOSED')
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS)
    expect(fake.channels).toHaveLength(count + 1)
    release()
  })

  it('soltar durante a espera da reabertura cancela a tentativa', async () => {
    const fake = createFakeRealtime()
    const release = acquireTripChannel({}, fake.client, TRIP, () => undefined)
    await flush()
    fake.channels[0]?.emitStatus('CLOSED')
    release()
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS)
    expect(fake.channels).toHaveLength(1)
  })

  it('sair e voltar rápido espera a remoção terminar antes de reabrir o tópico', async () => {
    const fake = createFakeRealtime()
    const key = {}
    const first = acquireTripChannel(key, fake.client, TRIP, () => undefined)
    await flush()
    fake.holdRemovals()
    first()
    const second = acquireTripChannel(key, fake.client, TRIP, () => undefined)
    await flush()
    expect(fake.channels).toHaveLength(1) // ainda esperando a remoção

    fake.releaseRemovals()
    await flush()
    expect(fake.channels).toHaveLength(2)
    expect(fake.openedWhileRemoving).toEqual([])
    second()
  })
})
