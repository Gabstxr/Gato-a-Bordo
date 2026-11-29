// @vitest-environment node
/**
 * Edge Function delete-trip de verdade (PENDENCIAS 1.6), no Supabase local: apagar a viagem
 * remove as pastas dela do Storage. Precisa das funções servidas:
 * `npx supabase functions serve` num terminal à parte. Sem isso, o teste pula com o motivo.
 *
 * Rodar: Docker Desktop aberto, `npx supabase start`, `npx supabase functions serve` e
 * `npm run test:db-local`.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Sql } from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { connect, localApi } from './local-db.ts'

const PASSWORD = 'senha-de-teste-local-123'

let api: { url: string; anonKey: string }
let pool: Sql
let functionsUp = false
const clients: SupabaseClient[] = []

// `npx supabase status` pode levar mais de 10 s numa máquina carregada.
beforeAll(async () => {
  api = localApi()
  pool = connect()
  try {
    // Sem token a função responde 401; o gateway sem a função servida responde outra coisa.
    const response = await fetch(`${api.url}/functions/v1/delete-trip`, {
      method: 'POST',
      headers: { apikey: api.anonKey, 'Content-Type': 'application/json' },
      body: '{}',
    })
    const body: unknown = await response.json().catch(() => null)
    functionsUp =
      response.status === 401 &&
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      body.error === 'not_authenticated'
  } catch {
    functionsUp = false
  }
}, 90_000)

afterAll(async () => {
  for (const client of clients) await client.auth.signOut().catch(() => {})
  await pool.end()
})

async function signedIn(label: string): Promise<{ client: SupabaseClient; id: string }> {
  const client = createClient(api.url, api.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  clients.push(client)
  const { data, error } = await client.auth.signUp({
    email: `${label}.${crypto.randomUUID()}@delete-trip.test`,
    password: PASSWORD,
  })
  if (error || !data.user) throw new Error(`signUp ${label}`, { cause: error })
  return { client, id: data.user.id }
}

function png(): Blob {
  const bytes = Uint8Array.from(
    atob(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    ),
    (char) => char.charCodeAt(0),
  )
  return new Blob([bytes], { type: 'image/png' })
}

async function coverCount(trip: string): Promise<number> {
  const rows = await pool<{ n: number }[]>`
    select count(*)::int as n from storage.objects
    where bucket_id = 'trip-covers' and name like ${`${trip}/%`}`
  return rows[0]?.n ?? -1
}

describe('Edge Function delete-trip no Supabase local', () => {
  it('editor é recusado (404); o dono apaga a viagem e a pasta da capa', async (context) => {
    if (!functionsUp) {
      context.skip('funções não servidas: rode `npx supabase functions serve`')
    }
    const owner = await signedIn('dona')
    const editor = await signedIn('editor')

    const { data: trip, error } = await owner.client
      .from('trips')
      .insert({
        title: 'Apagar',
        destination: 'Lisboa',
        start_date: '2027-01-10',
        end_date: '2027-01-20',
        currency: 'BRL',
      })
      .select('id')
      .single()
    if (error) throw new Error('trip', { cause: error })

    const { data: invite, error: inviteError } = await owner.client
      .rpc('create_trip_invite', { p_trip_id: trip.id, p_role: 'editor' })
      .single()
    if (inviteError) throw new Error('invite', { cause: inviteError })
    const token =
      typeof invite === 'object' &&
      invite !== null &&
      'token' in invite &&
      typeof invite.token === 'string'
        ? invite.token
        : null
    if (!token) throw new Error('convite sem token')
    const { error: acceptError } = await editor.client.rpc('accept_trip_invite', { p_token: token })
    if (acceptError) throw new Error('accept', { cause: acceptError })

    const upload = await owner.client.storage
      .from('trip-covers')
      .upload(`${trip.id}/cover.png`, png(), { contentType: 'image/png' })
    expect(upload.error).toBeNull()
    expect(await coverCount(trip.id)).toBe(1)

    const refused = await editor.client.functions.invoke('delete-trip', {
      body: { trip_id: trip.id },
    })
    const refusedStatus =
      refused.error && 'context' in refused.error && refused.error.context instanceof Response
        ? refused.error.context.status
        : null
    expect(refusedStatus).toBe(404)
    expect(await coverCount(trip.id)).toBe(1)

    const deleted = await owner.client.functions.invoke('delete-trip', {
      body: { trip_id: trip.id },
    })
    expect(deleted.error).toBeNull()
    expect(deleted.data).toEqual({ deleted: true })

    const rows = await pool<{ n: number }[]>`
      select count(*)::int as n from public.trips where id = ${trip.id}`
    expect(rows[0]?.n).toBe(0)
    // A limpeza do Storage roda depois da resposta (EdgeRuntime.waitUntil).
    await expect.poll(() => coverCount(trip.id), { timeout: 10_000, interval: 200 }).toBe(0)
  }, 60_000)
})
