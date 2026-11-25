import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'

import { testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch } from '@/test/fake-fetch'

import {
  acceptInvite,
  changeMemberRole,
  createInvite,
  fetchMembers,
  fetchPendingInvites,
  findMemberRole,
  leaveTrip,
  previewInvite,
  removeMember,
  revokeInvite,
} from './members-api'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const USER_ID = '00000000-0000-4000-8000-000000000002'
const INVITE_ID = '11111111-1111-4111-8111-111111111111'
const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90'
const MEMBERS_PATH = '/rest/v1/trip_members'
const INVITES_PATH = '/rest/v1/trip_invites'

type FetchMock = ReturnType<typeof fakeFetch>

function requestUrl(fetch: FetchMock, index = 0): URL {
  const input = fetch.mock.calls[index]?.[0]
  return new URL(input instanceof Request ? input.url : String(input))
}

function requestBody(fetch: FetchMock, index = 0): unknown {
  return JSON.parse(String(fetch.mock.calls[index]?.[1]?.body))
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {}
}

let consoleError: MockInstance<typeof console.error>

function loggedText(): string {
  return JSON.stringify(consoleError.mock.calls.map((call) => call.map(String)))
}

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('fetchMembers', () => {
  it('junta o perfil, ordena dono primeiro e usa nome de reserva sem perfil', async () => {
    const fetch = fakeFetch([
      {
        method: 'GET',
        path: MEMBERS_PATH,
        respond: {
          status: 200,
          body: [
            {
              user_id: 'u-viewer',
              role: 'viewer',
              joined_at: '2026-11-03T00:00:00Z',
              profiles: { display_name: 'Caio' },
            },
            {
              user_id: 'u-sem-perfil',
              role: 'editor',
              joined_at: '2026-11-02T00:00:00Z',
              profiles: null,
            },
            {
              user_id: 'u-owner',
              role: 'owner',
              joined_at: '2026-11-01T00:00:00Z',
              profiles: { display_name: 'Ana' },
            },
          ],
        },
      },
    ])
    const members = await fetchMembers(testClient(fetch), TRIP_ID)

    expect(members.map((member) => [member.userId, member.displayName])).toEqual([
      ['u-owner', 'Ana'],
      ['u-sem-perfil', 'Pessoa sem nome'],
      ['u-viewer', 'Caio'],
    ])
    expect(requestUrl(fetch).searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)
    expect(findMemberRole(members, 'u-viewer')).toBe('viewer')
    expect(findMemberRole(members, 'ninguem')).toBeNull()
  })

  it('erro do servidor lança', async () => {
    const fetch = fakeFetch([
      { method: 'GET', path: MEMBERS_PATH, respond: { status: 500, body: { message: 'x' } } },
    ])
    await expect(fetchMembers(testClient(fetch), TRIP_ID)).rejects.toThrow()
  })
})

describe('createInvite', () => {
  const CREATE_PATH = '/rest/v1/rpc/create_trip_invite'

  it('devolve o token da resposta e envia só trip e papel por POST', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: CREATE_PATH,
        respond: {
          status: 200,
          body: [{ invite_id: INVITE_ID, token: TOKEN, expires_at: '2026-12-01T00:00:00Z' }],
        },
      },
    ])
    const result = await createInvite(testClient(fetch), TRIP_ID, 'viewer')

    expect(result).toEqual({
      ok: true,
      inviteId: INVITE_ID,
      token: TOKEN,
      expiresAt: '2026-12-01T00:00:00Z',
    })
    expect(calledRoutes(fetch)).toEqual([`POST ${CREATE_PATH}`])
    expect(requestBody(fetch)).toEqual({ p_trip_id: TRIP_ID, p_role: 'viewer' })
    expect(loggedText()).not.toContain(TOKEN)
  })

  it('too_many_pending_invites vira código traduzível', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: CREATE_PATH,
        respond: { status: 400, body: { code: 'P0001', message: 'too_many_pending_invites' } },
      },
    ])
    expect(await createInvite(testClient(fetch), TRIP_ID, 'editor')).toEqual({
      ok: false,
      reason: 'server',
      code: 'too_many_pending_invites',
    })
  })

  it('22P02 vira invalid_invite_role; rede vira network', async () => {
    const enumError = fakeFetch([
      {
        method: 'POST',
        path: CREATE_PATH,
        respond: { status: 400, body: { code: '22P02', message: 'invalid input value for enum' } },
      },
    ])
    expect(await createInvite(testClient(enumError), TRIP_ID, 'editor')).toMatchObject({
      ok: false,
      code: 'invalid_invite_role',
    })

    const offline = fakeFetch([{ method: 'POST', path: CREATE_PATH, respond: 'network-error' }])
    expect(await createInvite(testClient(offline), TRIP_ID, 'editor')).toEqual({
      ok: false,
      reason: 'network',
      code: 'unknown',
    })
  })
})

describe('fetchPendingInvites', () => {
  const NOW = new Date('2026-11-24T12:00:00Z')
  const FUTURE = '2026-12-01T00:00:00Z'

  it('pede colunas explícitas, nunca token_hash nem *', async () => {
    const fetch = fakeFetch([
      { method: 'GET', path: INVITES_PATH, respond: { status: 200, body: [] } },
    ])
    await fetchPendingInvites(testClient(fetch), TRIP_ID, NOW)

    const select = requestUrl(fetch).searchParams.get('select')
    expect(select).not.toBeNull()
    expect(select).not.toContain('token_hash')
    expect(select).not.toContain('*')
    expect(select?.split(',')).toEqual(
      expect.arrayContaining(['id', 'trip_id', 'role', 'created_at', 'expires_at']),
    )
    expect(requestUrl(fetch).searchParams.get('accepted_at')).toBe('is.null')
    expect(requestUrl(fetch).searchParams.get('revoked_at')).toBe('is.null')
  })

  it('mantém só os pendentes (descarta expirados pelo relógio)', async () => {
    const base = { trip_id: TRIP_ID, accepted_at: null, revoked_at: null }
    const fetch = fakeFetch([
      {
        method: 'GET',
        path: INVITES_PATH,
        respond: {
          status: 200,
          body: [
            {
              ...base,
              id: 'a',
              role: 'editor',
              created_at: '2026-11-23T00:00:00Z',
              expires_at: FUTURE,
            },
            {
              ...base,
              id: 'b',
              role: 'viewer',
              created_at: '2026-11-01T00:00:00Z',
              expires_at: '2026-11-08T00:00:00Z',
            },
          ],
        },
      },
    ])
    expect(await fetchPendingInvites(testClient(fetch), TRIP_ID, NOW)).toEqual([
      { id: 'a', role: 'editor', createdAt: '2026-11-23T00:00:00Z', expiresAt: FUTURE },
    ])
  })
})

describe('revokeInvite', () => {
  it('atualiza só revoked_at do convite pelo id', async () => {
    const fetch = fakeFetch([{ method: 'PATCH', path: INVITES_PATH, respond: { status: 204 } }])

    expect(await revokeInvite(testClient(fetch), INVITE_ID)).toEqual({ ok: true })
    expect(requestUrl(fetch).searchParams.get('id')).toBe(`eq.${INVITE_ID}`)
    expect(Object.keys(asRecord(requestBody(fetch)))).toEqual(['revoked_at'])
  })

  it('nenhuma linha afetada (RLS) conta como falha do servidor', async () => {
    const fetch = fakeFetch([
      {
        method: 'PATCH',
        path: INVITES_PATH,
        respond: { status: 204, headers: { 'Content-Range': '*/0' } },
      },
    ])
    expect(await revokeInvite(testClient(fetch), INVITE_ID)).toEqual({
      ok: false,
      reason: 'server',
      code: 'unknown',
    })
  })
})

describe('changeMemberRole / removeMember / leaveTrip', () => {
  it('changeMemberRole faz PATCH só com o papel, filtrando viagem e usuário', async () => {
    const fetch = fakeFetch([{ method: 'PATCH', path: MEMBERS_PATH, respond: { status: 204 } }])

    expect(await changeMemberRole(testClient(fetch), TRIP_ID, USER_ID, 'viewer')).toEqual({
      ok: true,
    })
    expect(calledRoutes(fetch)).toEqual([`PATCH ${MEMBERS_PATH}`])
    expect(requestBody(fetch)).toEqual({ role: 'viewer' })
    expect(requestUrl(fetch).searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)
    expect(requestUrl(fetch).searchParams.get('user_id')).toBe(`eq.${USER_ID}`)
  })

  it('removeMember faz DELETE da linha do membro', async () => {
    const fetch = fakeFetch([{ method: 'DELETE', path: MEMBERS_PATH, respond: { status: 204 } }])

    expect(await removeMember(testClient(fetch), TRIP_ID, USER_ID)).toEqual({ ok: true })
    expect(calledRoutes(fetch)).toEqual([`DELETE ${MEMBERS_PATH}`])
    expect(requestUrl(fetch).searchParams.get('user_id')).toBe(`eq.${USER_ID}`)
  })

  it('leaveTrip faz DELETE da própria linha', async () => {
    const fetch = fakeFetch([{ method: 'DELETE', path: MEMBERS_PATH, respond: { status: 204 } }])

    expect(await leaveTrip(testClient(fetch), TRIP_ID, USER_ID)).toEqual({ ok: true })
    expect(requestUrl(fetch).searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)
    expect(requestUrl(fetch).searchParams.get('user_id')).toBe(`eq.${USER_ID}`)
  })

  it('diferencia recusa do servidor de falha de rede', async () => {
    const refused = fakeFetch([
      {
        method: 'DELETE',
        path: MEMBERS_PATH,
        respond: { status: 403, body: { code: '42501', message: 'x' } },
      },
    ])
    expect(await leaveTrip(testClient(refused), TRIP_ID, USER_ID)).toEqual({
      ok: false,
      reason: 'server',
      code: 'unknown',
    })

    const offline = fakeFetch([{ method: 'DELETE', path: MEMBERS_PATH, respond: 'network-error' }])
    expect(await leaveTrip(testClient(offline), TRIP_ID, USER_ID)).toEqual({
      ok: false,
      reason: 'network',
      code: 'unknown',
    })
  })
})

describe('previewInvite', () => {
  const PREVIEW_PATH = '/rest/v1/rpc/get_trip_invite'
  const VALID_ROW = {
    trip_id: TRIP_ID,
    trip_title: 'Férias',
    trip_destination: 'Lisboa',
    start_date: '2027-07-01',
    end_date: '2027-07-10',
    role: 'editor',
    invited_by_name: 'Ana',
    status: 'valid',
    already_member: false,
  }

  it('mapeia a linha e envia o token só no corpo de um POST', async () => {
    const fetch = fakeFetch([
      { method: 'POST', path: PREVIEW_PATH, respond: { status: 200, body: [VALID_ROW] } },
    ])

    expect(await previewInvite(testClient(fetch), TOKEN)).toEqual({
      ok: true,
      invite: {
        status: 'valid',
        role: 'editor',
        alreadyMember: false,
        trip: {
          id: TRIP_ID,
          title: 'Férias',
          destination: 'Lisboa',
          startDate: '2027-07-01',
          endDate: '2027-07-10',
        },
        invitedByName: 'Ana',
      },
    })
    expect(requestUrl(fetch).toString()).not.toContain(TOKEN)
    expect(requestBody(fetch)).toEqual({ p_token: TOKEN })
  })

  it('convite não válido: campos da viagem nulos viram trip null', async () => {
    const row = {
      ...VALID_ROW,
      status: 'expired',
      trip_id: null,
      trip_title: null,
      trip_destination: null,
      start_date: null,
      end_date: null,
      invited_by_name: null,
    }
    const fetch = fakeFetch([
      { method: 'POST', path: PREVIEW_PATH, respond: { status: 200, body: [row] } },
    ])

    expect(await previewInvite(testClient(fetch), TOKEN)).toEqual({
      ok: true,
      invite: {
        status: 'expired',
        role: 'editor',
        alreadyMember: false,
        trip: null,
        invitedByName: null,
      },
    })
  })

  it('token inexistente: invite null; status desconhecido: falha', async () => {
    const empty = fakeFetch([
      { method: 'POST', path: PREVIEW_PATH, respond: { status: 200, body: [] } },
    ])
    expect(await previewInvite(testClient(empty), TOKEN)).toEqual({ ok: true, invite: null })

    const weird = fakeFetch([
      {
        method: 'POST',
        path: PREVIEW_PATH,
        respond: { status: 200, body: [{ ...VALID_ROW, status: 'abc' }] },
      },
    ])
    expect(await previewInvite(testClient(weird), TOKEN)).toEqual({ ok: false, reason: 'server' })
  })

  it('rede e servidor são diferenciados e o token não vai para o log', async () => {
    const offline = fakeFetch([{ method: 'POST', path: PREVIEW_PATH, respond: 'network-error' }])
    expect(await previewInvite(testClient(offline), TOKEN)).toEqual({
      ok: false,
      reason: 'network',
    })

    const broken = fakeFetch([
      {
        method: 'POST',
        path: PREVIEW_PATH,
        respond: { status: 500, body: { message: `erro com ${TOKEN}` } },
      },
    ])
    expect(await previewInvite(testClient(broken), TOKEN)).toEqual({ ok: false, reason: 'server' })
    expect(loggedText()).not.toContain(TOKEN)
  })
})

describe('acceptInvite', () => {
  const ACCEPT_PATH = '/rest/v1/rpc/accept_trip_invite'

  it('sucesso devolve o trip_id', async () => {
    const fetch = fakeFetch([
      { method: 'POST', path: ACCEPT_PATH, respond: { status: 200, body: TRIP_ID } },
    ])

    expect(await acceptInvite(testClient(fetch), TOKEN)).toEqual({ ok: true, tripId: TRIP_ID })
    expect(requestBody(fetch)).toEqual({ p_token: TOKEN })
  })

  it('erro P0001 vira o código traduzível e o token não vai para o log', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: ACCEPT_PATH,
        respond: {
          status: 400,
          body: { code: 'P0001', message: 'invite_expired', details: TOKEN },
        },
      },
    ])

    expect(await acceptInvite(testClient(fetch), TOKEN)).toEqual({
      ok: false,
      reason: 'server',
      code: 'invite_expired',
    })
    expect(loggedText()).not.toContain(TOKEN)
  })

  it('falha de rede', async () => {
    const fetch = fakeFetch([{ method: 'POST', path: ACCEPT_PATH, respond: 'network-error' }])

    expect(await acceptInvite(testClient(fetch), TOKEN)).toEqual({
      ok: false,
      reason: 'network',
      code: 'unknown',
    })
  })
})

describe('escritas: contagem e recusas silenciosas da RLS', () => {
  const ZERO_ROWS = { 'Content-Range': '*/0' }

  function preferHeader(fetch: FetchMock): string | null {
    return new Headers(fetch.mock.calls[0]?.[1]?.headers).get('Prefer')
  }

  it('update e delete pedem count=exact', async () => {
    const patch = fakeFetch([{ method: 'PATCH', path: MEMBERS_PATH, respond: { status: 204 } }])
    await changeMemberRole(testClient(patch), TRIP_ID, USER_ID, 'viewer')
    expect(preferHeader(patch)).toContain('count=exact')

    const revoke = fakeFetch([{ method: 'PATCH', path: INVITES_PATH, respond: { status: 204 } }])
    await revokeInvite(testClient(revoke), INVITE_ID)
    expect(preferHeader(revoke)).toContain('count=exact')

    const del = fakeFetch([{ method: 'DELETE', path: MEMBERS_PATH, respond: { status: 204 } }])
    await removeMember(testClient(del), TRIP_ID, USER_ID)
    expect(preferHeader(del)).toContain('count=exact')

    const leave = fakeFetch([{ method: 'DELETE', path: MEMBERS_PATH, respond: { status: 204 } }])
    await leaveTrip(testClient(leave), TRIP_ID, USER_ID)
    expect(preferHeader(leave)).toContain('count=exact')
  })

  it.each([
    [
      'changeMemberRole',
      'PATCH',
      (fetch: FetchMock) => changeMemberRole(testClient(fetch), TRIP_ID, USER_ID, 'viewer'),
    ],
    [
      'removeMember',
      'DELETE',
      (fetch: FetchMock) => removeMember(testClient(fetch), TRIP_ID, USER_ID),
    ],
    ['leaveTrip', 'DELETE', (fetch: FetchMock) => leaveTrip(testClient(fetch), TRIP_ID, USER_ID)],
  ])('%s: Content-Range */0 (RLS filtrou tudo) é falha do servidor', async (_name, method, run) => {
    const fetch = fakeFetch([
      { method, path: MEMBERS_PATH, respond: { status: 204, headers: ZERO_ROWS } },
    ])
    expect(await run(fetch)).toEqual({ ok: false, reason: 'server', code: 'unknown' })
  })
})

describe('escritas: código do servidor', () => {
  const HAS_FINANCE = { status: 409, body: { code: 'P0001', message: 'member_has_finance' } }

  it('removeMember propaga member_has_finance', async () => {
    const fetch = fakeFetch([{ method: 'DELETE', path: MEMBERS_PATH, respond: HAS_FINANCE }])
    expect(await removeMember(testClient(fetch), TRIP_ID, USER_ID)).toEqual({
      ok: false,
      reason: 'server',
      code: 'member_has_finance',
    })
  })

  it('leaveTrip propaga o mesmo erro como self_has_finance', async () => {
    const fetch = fakeFetch([{ method: 'DELETE', path: MEMBERS_PATH, respond: HAS_FINANCE }])
    expect(await leaveTrip(testClient(fetch), TRIP_ID, USER_ID)).toEqual({
      ok: false,
      reason: 'server',
      code: 'self_has_finance',
    })
  })

  it('household_full é reconhecido; mensagens desconhecidas viram unknown', async () => {
    const full = fakeFetch([
      {
        method: 'PATCH',
        path: MEMBERS_PATH,
        respond: { status: 400, body: { code: 'P0001', message: 'household_full' } },
      },
    ])
    expect(await changeMemberRole(testClient(full), TRIP_ID, USER_ID, 'viewer')).toMatchObject({
      code: 'household_full',
    })
    const weird = fakeFetch([
      {
        method: 'DELETE',
        path: MEMBERS_PATH,
        respond: { status: 400, body: { code: 'P0001', message: 'algo_novo' } },
      },
    ])
    expect(await removeMember(testClient(weird), TRIP_ID, USER_ID)).toMatchObject({
      code: 'unknown',
    })
  })

  it('changeMemberRole com 403/42501 é recusa genérica do servidor', async () => {
    const fetch = fakeFetch([
      {
        method: 'PATCH',
        path: MEMBERS_PATH,
        respond: { status: 403, body: { code: '42501', message: 'permission denied' } },
      },
    ])
    expect(await changeMemberRole(testClient(fetch), TRIP_ID, USER_ID, 'viewer')).toEqual({
      ok: false,
      reason: 'server',
      code: 'unknown',
    })
  })
})
