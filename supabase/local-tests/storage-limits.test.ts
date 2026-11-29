// @vitest-environment node
/**
 * Limite de capas por viagem no Storage real (PENDENCIAS 3.8), no Supabase local: o erro
 * `too_many_cover_uploads` é levantado dentro da política do bucket `trip-covers`. Este teste
 * registra o que o Storage API devolve ao cliente quando a pasta da viagem já tem 20 objetos.
 *
 * Rodar: Docker Desktop aberto, `npx supabase start` e `npm run test:db-local`.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { localApi } from './local-db.ts'

const LIMIT = 20
let client: SupabaseClient

// `npx supabase status` pode levar mais de 10 s numa máquina carregada.
beforeAll(async () => {
  const api = localApi()
  client = createClient(api.url, api.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await client.auth.signUp({
    email: `capas.${crypto.randomUUID()}@storage.test`,
    password: 'senha-de-teste-local-123',
  })
  if (error) throw new Error('signUp', { cause: error })
}, 90_000)

afterAll(async () => {
  await client.auth.signOut().catch(() => {})
})

/** PNG 1x1 válido. */
function png(): Blob {
  const bytes = Uint8Array.from(
    atob(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    ),
    (char) => char.charCodeAt(0),
  )
  return new Blob([bytes], { type: 'image/png' })
}

describe('bucket trip-covers: limite de objetos por viagem', () => {
  it('a 21ª capa é recusada; o Storage devolve só "database error, code: P0001"', async () => {
    const { data: trip, error } = await client
      .from('trips')
      .insert({
        title: 'Capas',
        destination: 'Lisboa',
        start_date: '2027-01-10',
        end_date: '2027-01-20',
        currency: 'BRL',
      })
      .select('id')
      .single()
    if (error) throw new Error('trip', { cause: error })

    for (let index = 0; index < LIMIT; index += 1) {
      const upload = await client.storage
        .from('trip-covers')
        .upload(`${trip.id}/cover-${String(index)}.png`, png(), { contentType: 'image/png' })
      expect(upload.error).toBeNull()
    }

    const extra = await client.storage
      .from('trip-covers')
      .upload(`${trip.id}/cover-extra.png`, png(), { contentType: 'image/png' })

    expect(extra.error).not.toBeNull()
    // O Storage API não repassa o texto da exceção; `uploadCover` reconhece este formato.
    expect(extra.error?.message).toBe('database error, code: P0001')
  }, 60_000)
})
