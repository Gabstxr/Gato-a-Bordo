// @vitest-environment node
/**
 * Autorização do servidor Realtime real (PENDENCIAS 3.3), no Supabase local: o canal privado
 * `trip:<id>` só aceita membros. O stub do PGlite não cobre o servidor; aqui o cliente é o
 * `supabase-js` de verdade, com login pelo Auth local e o broadcast disparado pelo trigger.
 *
 * Rodar: Docker Desktop aberto, `npx supabase start` e `npm run test:db-local`.
 */
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { localApi } from './local-db.ts'

const PASSWORD = 'senha-de-teste-local-123'
const WAIT_MS = 4_000

const clients: SupabaseClient[] = []
let api: { url: string; anonKey: string }

// `npx supabase status` pode levar mais de 10 s numa máquina carregada.
beforeAll(() => {
  api = localApi()
}, 90_000)

afterAll(async () => {
  for (const client of clients) {
    await client.removeAllChannels()
    await client.auth.signOut().catch(() => {})
  }
})

function newClient(): SupabaseClient {
  const client = createClient(api.url, api.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  clients.push(client)
  return client
}

/** Cadastro pelo Auth local (confirmação de e-mail desligada): já devolve um cliente logado. */
async function signedIn(label: string): Promise<{ client: SupabaseClient; id: string }> {
  const client = newClient()
  const email = `${label}.${crypto.randomUUID()}@realtime.test`
  const { data, error } = await client.auth.signUp({
    email,
    password: PASSWORD,
    options: { data: { display_name: label } },
  })
  if (error || !data.user || !data.session) throw new Error(`signUp ${label}`, { cause: error })
  return { client, id: data.user.id }
}

interface Listener {
  channel: RealtimeChannel
  statuses: string[]
  messages: unknown[]
}

/** Assina o canal privado da viagem como o app faz e espera o primeiro status final. */
async function listen(client: SupabaseClient, trip: string, waitMs = WAIT_MS): Promise<Listener> {
  await client.realtime.setAuth()
  const statuses: string[] = []
  const messages: unknown[] = []
  const channel = client.channel(`trip:${trip}`, { config: { private: true } })
  channel.on('broadcast', { event: 'change' }, (message) => {
    messages.push(message.payload)
  })
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, waitMs)
    channel.subscribe((status) => {
      statuses.push(status)
      if (status !== 'CLOSED') {
        clearTimeout(timer)
        resolve()
      }
    })
  })
  return { channel, statuses, messages }
}

async function until(check: () => boolean, ms = WAIT_MS): Promise<void> {
  const deadline = Date.now() + ms
  while (!check() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

async function rename(owner: SupabaseClient, trip: string, title: string): Promise<void> {
  const { error } = await owner.from('trips').update({ title }).eq('id', trip)
  if (error) throw new Error('rename', { cause: error })
}

describe('canal privado trip:<id> no servidor Realtime local', () => {
  it('membro recebe; não membro, anon e ex-membro que reconecta são recusados', async () => {
    const owner = await signedIn('dona')
    const outsider = await signedIn('fora')
    const former = await signedIn('ex')
    const anon = newClient()

    const { data: trip, error } = await owner.client
      .from('trips')
      .insert({
        title: 'Realtime',
        destination: 'Lisboa',
        start_date: '2027-01-10',
        end_date: '2027-01-20',
        currency: 'BRL',
      })
      .select('id')
      .single()
    if (error) throw new Error('trip', { cause: error })

    const { data: invite, error: inviteError } = await owner.client
      .rpc('create_trip_invite', { p_trip_id: trip.id, p_role: 'viewer' })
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
    const { error: acceptError } = await former.client.rpc('accept_trip_invite', {
      p_token: token,
    })
    if (acceptError) throw new Error('accept', { cause: acceptError })

    const ownerChannel = await listen(owner.client, trip.id)
    const formerChannel = await listen(former.client, trip.id)
    const outsiderChannel = await listen(outsider.client, trip.id)
    const anonChannel = await listen(anon, trip.id)

    expect(ownerChannel.statuses).toContain('SUBSCRIBED')
    expect(formerChannel.statuses).toContain('SUBSCRIBED')
    expect(outsiderChannel.statuses).not.toContain('SUBSCRIBED')
    expect(anonChannel.statuses).not.toContain('SUBSCRIBED')

    await rename(owner.client, trip.id, 'Realtime 2')
    await until(() => ownerChannel.messages.length > 0 && formerChannel.messages.length > 0)
    expect(ownerChannel.messages).toContainEqual(expect.objectContaining({ table: 'trips' }))
    expect(formerChannel.messages.length).toBeGreaterThan(0)
    expect(outsiderChannel.messages).toEqual([])
    expect(anonChannel.messages).toEqual([])

    // Remove o ex-membro. Quem continua conectado só perde o acesso ao reconectar ou renovar o
    // token (risco residual documentado); o app sai do canal ao recarregar a viagem (3.4).
    const { error: removeError } = await owner.client
      .from('trip_members')
      .delete()
      .eq('trip_id', trip.id)
      .eq('user_id', former.id)
    if (removeError) throw new Error('remove', { cause: removeError })

    // Ainda conectado, o ex-membro recebe o aviso (sem dados) da própria remoção: é o que faz o
    // app recarregar a viagem e sair do canal.
    await until(() =>
      formerChannel.messages.some(
        (message) =>
          typeof message === 'object' &&
          message !== null &&
          'table' in message &&
          message.table === 'trip_members',
      ),
    )
    expect(formerChannel.messages).toContainEqual(
      expect.objectContaining({ table: 'trip_members', op: 'DELETE' }),
    )

    await former.client.removeChannel(formerChannel.channel)
    const rejoined = await listen(former.client, trip.id, 10_000)
    expect(rejoined.statuses).not.toContain('SUBSCRIBED')

    const before = ownerChannel.messages.length
    await rename(owner.client, trip.id, 'Realtime 3')
    await until(() => ownerChannel.messages.length > before)
    expect(ownerChannel.messages.length).toBeGreaterThan(before)
    expect(rejoined.messages).toEqual([])
    expect(outsiderChannel.messages).toEqual([])
    expect(anonChannel.messages).toEqual([])
  }, 60_000)
})
