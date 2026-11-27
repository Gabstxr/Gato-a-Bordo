import { describe, expect, it, vi } from 'vitest'

import { testClient } from '@/test/fake-auth'

import { toRealtimeClient } from './realtime-client'

describe('toRealtimeClient', () => {
  it('abre o canal privado trip:<id>', () => {
    const client = testClient()
    const channel = vi.spyOn(client, 'channel')
    toRealtimeClient(client).openChannel('abc')
    expect(channel).toHaveBeenCalledWith('trip:abc', {
      config: expect.objectContaining({ private: true }),
    })
  })

  it('autentica o Realtime com o token da sessão (setAuth sem argumento)', async () => {
    const client = testClient()
    const setAuth = vi.spyOn(client.realtime, 'setAuth').mockResolvedValue(undefined)
    await toRealtimeClient(client).authenticate()
    expect(setAuth).toHaveBeenCalledWith()
  })
})
