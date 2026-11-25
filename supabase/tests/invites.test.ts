// @vitest-environment node
/**
 * Convites por link (public.trip_invites + RPCs create/get/accept_trip_invite).
 */
import { createHash, randomBytes } from 'node:crypto'
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  acceptInvite,
  addMember,
  createInvite,
  createTestDb,
  createTrip,
  mutateAs,
  queryAs,
  queryAsAnon,
  signUp,
} from './harness.ts'

const RLS_VIOLATION = { code: '42501', message: expect.stringMatching(/row-level security/) }
const PERMISSION_DENIED = { code: '42501', message: expect.stringMatching(/permission denied/) }
const inviteError = (message: string) => ({ code: 'P0001', message })
const NOT_OWNER = { code: '42501', message: 'not_trip_owner' }
const NOT_AUTHENTICATED = { code: '42501', message: 'not_authenticated' }

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

async function superSelect<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows
}

const sha256Hex = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex')

/** Token com o formato certo que não corresponde a nenhum convite. */
const unknownToken = () => randomBytes(32).toString('hex')

interface InvitePreview {
  trip_id: string
  trip_title: string
  trip_destination: string
  start_date: string
  end_date: string
  role: string
  invited_by_name: string
  status: string
  already_member: boolean
}

function getInvite(userId: string, token: string): Promise<InvitePreview[]> {
  return queryAs<InvitePreview>(db, userId, 'select * from public.get_trip_invite($1)', [token])
}

function createInviteRaw(userId: string, tripId: string, role: string) {
  return queryAs(db, userId, 'select * from public.create_trip_invite($1, $2)', [tripId, role])
}

async function inviteState(inviteId: string) {
  return superSelect<{
    accepted_at: string | null
    accepted_by: string | null
    revoked_at: string | null
  }>('select accepted_at, accepted_by, revoked_at from public.trip_invites where id = $1', [
    inviteId,
  ])
}

async function roleOf(tripId: string, userId: string): Promise<string | undefined> {
  const rows = await superSelect<{ role: string }>(
    'select role from public.trip_members where trip_id = $1 and user_id = $2',
    [tripId, userId],
  )
  return rows[0]?.role
}

/** Faz o convite expirar (como superuser), mantendo o CHECK expires_at > created_at. */
async function expire(inviteId: string) {
  await db.query(
    `update public.trip_invites
        set created_at = now() - interval '8 days', expires_at = now() - interval '1 second'
      where id = $1`,
    [inviteId],
  )
}

const revokeSql = 'update public.trip_invites set revoked_at = now() where id = $1'

async function setup() {
  const owner = await signUp(db, 'owner', { display_name: 'Olívia Owner' })
  const editor = await signUp(db, 'editor')
  const viewer = await signUp(db, 'viewer')
  const outsider = await signUp(db, 'outsider')
  const trip = await createTrip(db, owner, {
    title: 'Patagônia',
    destination: 'El Chaltén',
    start_date: '2027-02-01',
    end_date: '2027-02-15',
  })
  await addMember(db, owner, trip, editor, 'editor')
  await addMember(db, owner, trip, viewer, 'viewer')
  return { owner, editor, viewer, outsider, trip }
}

describe('create_trip_invite', () => {
  it('owner cria convite editor/viewer com expiração de 7 dias', async () => {
    const { owner, trip } = await setup()
    for (const role of ['editor', 'viewer'] as const) {
      const invite = await createInvite(db, owner, trip, role)
      const rows = await superSelect<{
        trip_id: string
        role: string
        created_by: string
        seven_days: boolean
        accepted_at: null
        revoked_at: null
      }>(
        `select trip_id, role, created_by, accepted_at, revoked_at,
                expires_at - created_at = interval '7 days' as seven_days
           from public.trip_invites where id = $1`,
        [invite.invite_id],
      )
      expect(rows).toEqual([
        {
          trip_id: trip,
          role,
          created_by: owner,
          seven_days: true,
          accepted_at: null,
          revoked_at: null,
        },
      ])
    }
  })

  it('editor, viewer e não membro não criam convite; viagem inexistente também é negada', async () => {
    const { editor, viewer, outsider, trip } = await setup()
    for (const user of [editor, viewer, outsider]) {
      for (const role of ['editor', 'viewer']) {
        await expect(createInviteRaw(user, trip, role)).rejects.toMatchObject(NOT_OWNER)
      }
    }
    const { owner } = await setup()
    await expect(
      createInviteRaw(owner, '00000000-0000-4000-8000-000000000000', 'viewer'),
    ).rejects.toMatchObject(NOT_OWNER)
    expect(
      await superSelect(
        'select 1 from public.trip_invites where trip_id = $1 and accepted_at is null',
        [trip],
      ),
    ).toHaveLength(0)
  })

  it('owner de outra viagem não cria convite para esta', async () => {
    const { trip } = await setup()
    const other = await signUp(db, 'other-owner')
    await createTrip(db, other)
    await expect(createInviteRaw(other, trip, 'viewer')).rejects.toMatchObject(NOT_OWNER)
  })

  it('papel owner (ou nulo) é rejeitado', async () => {
    const { owner, trip } = await setup()
    await expect(createInviteRaw(owner, trip, 'owner')).rejects.toMatchObject({
      code: '22023',
      message: 'invalid_invite_role',
    })
    await expect(
      queryAs(db, owner, 'select * from public.create_trip_invite($1, null)', [trip]),
    ).rejects.toMatchObject({ code: '22023', message: 'invalid_invite_role' })
    expect(
      await superSelect(
        'select 1 from public.trip_invites where trip_id = $1 and accepted_at is null',
        [trip],
      ),
    ).toHaveLength(0)
  })

  it('token é devolvido uma vez (64 hex, único) e só o sha256 é armazenado', async () => {
    const { owner, trip } = await setup()
    const first = await createInvite(db, owner, trip, 'viewer')
    const second = await createInvite(db, owner, trip, 'viewer')
    expect(first.token).toMatch(/^[0-9a-f]{64}$/)
    expect(second.token).not.toBe(first.token)

    const rows = await superSelect<Record<string, unknown>>(
      'select * from public.trip_invites where id = $1',
      [first.invite_id],
    )
    const row = rows[0]
    expect(row?.token_hash).toBe(sha256Hex(first.token))
    // Nenhuma coluna guarda o token em texto puro.
    expect(Object.values(row ?? {})).not.toContain(first.token)
  })

  it('sem sessão (authenticated sem sub) as RPCs falham com not_authenticated', async () => {
    const { owner, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    const calls: [string, unknown[]][] = [
      ['select * from public.create_trip_invite($1, $2)', [trip, 'viewer']],
      ['select * from public.get_trip_invite($1)', [invite.token]],
      ['select public.accept_trip_invite($1)', [invite.token]],
    ]
    for (const [sql, params] of calls) {
      await expect(
        db.transaction(async (tx) => {
          await tx.exec('set local role authenticated')
          return tx.query(sql, params)
        }),
      ).rejects.toMatchObject(NOT_AUTHENTICATED)
    }
  })
})

describe('leitura de trip_invites', () => {
  it('owner lê os convites da viagem (com status), mas nunca token_hash', async () => {
    const { owner, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'editor')

    const rows = await queryAs(
      db,
      owner,
      `select id, trip_id, role, created_by, created_at, expires_at, accepted_at, accepted_by,
              revoked_at
         from public.trip_invites where trip_id = $1 and id = $2`,
      [trip, invite.invite_id],
    )
    expect(rows).toHaveLength(1)

    await expect(
      queryAs(db, owner, 'select token_hash from public.trip_invites'),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    await expect(queryAs(db, owner, 'select * from public.trip_invites')).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    // Nem como filtro (seria um oráculo de hash).
    await expect(
      queryAs(db, owner, 'select id from public.trip_invites where token_hash = $1', [
        sha256Hex(invite.token),
      ]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    const privileges = await superSelect<{ can: boolean }>(
      "select has_column_privilege('authenticated', 'public.trip_invites', 'token_hash', 'select') as can",
    )
    expect(privileges).toEqual([{ can: false }])
  })

  it('editor, viewer e não membro não veem convites', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    await createInvite(db, owner, trip, 'viewer')
    for (const user of [editor, viewer, outsider]) {
      expect(
        await queryAs(db, user, 'select id from public.trip_invites where trip_id = $1', [trip]),
      ).toHaveLength(0)
    }
    expect(
      await queryAs(db, owner, 'select id from public.trip_invites where trip_id = $1', [trip]),
    ).toHaveLength(3) // 2 do setup (já aceitos) + 1 pendente
  })

  it('ninguém insere nem apaga convite diretamente', async () => {
    const { owner, outsider, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    for (const user of [owner, outsider]) {
      await expect(
        mutateAs(
          db,
          user,
          "insert into public.trip_invites (trip_id, role, token_hash) values ($1, 'viewer', $2)",
          [trip, sha256Hex('conhecido')],
        ),
      ).rejects.toMatchObject(PERMISSION_DENIED)
      await expect(
        mutateAs(db, user, 'delete from public.trip_invites where id = $1', [invite.invite_id]),
      ).rejects.toMatchObject(PERMISSION_DENIED)
    }
  })

  it('owner não altera papel, expiração nem aceite pela API', async () => {
    const { owner, outsider, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    for (const set of [
      "role = 'editor'",
      "expires_at = now() + interval '1 year'",
      'accepted_at = now()',
      `accepted_by = '${outsider}'`,
      "token_hash = repeat('a', 64)",
    ]) {
      await expect(
        mutateAs(db, owner, `update public.trip_invites set ${set} where id = $1`, [
          invite.invite_id,
        ]),
      ).rejects.toMatchObject(PERMISSION_DENIED)
    }
  })
})

describe('get_trip_invite', () => {
  it('convite válido: dados da viagem, quem convidou, sem token_hash nem ids de usuário', async () => {
    const { owner, outsider, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'editor')
    const rows = await getInvite(outsider, invite.token)
    expect(rows).toEqual([
      {
        trip_id: trip,
        trip_title: 'Patagônia',
        trip_destination: 'El Chaltén',
        start_date: expect.anything(),
        end_date: expect.anything(),
        role: 'editor',
        invited_by_name: 'Olívia Owner',
        status: 'valid',
        already_member: false,
      },
    ])
    const row = rows[0]
    expect(Object.keys(row ?? {}).sort()).toEqual(
      [
        'already_member',
        'end_date',
        'invited_by_name',
        'role',
        'start_date',
        'status',
        'trip_destination',
        'trip_id',
        'trip_title',
      ].sort(),
    )
    expect(Object.values(row ?? {})).not.toContain(owner)
    expect(Object.values(row ?? {})).not.toContain(sha256Hex(invite.token))
  })

  it('status expired, revoked e used; already_member para quem já é membro', async () => {
    const { owner, viewer, outsider, trip } = await setup()

    const expired = await createInvite(db, owner, trip, 'viewer')
    await expire(expired.invite_id)
    expect((await getInvite(outsider, expired.token))[0]?.status).toBe('expired')

    const revoked = await createInvite(db, owner, trip, 'viewer')
    expect(await mutateAs(db, owner, revokeSql, [revoked.invite_id])).toBe(1)
    expect((await getInvite(outsider, revoked.token))[0]?.status).toBe('revoked')

    const used = await createInvite(db, owner, trip, 'viewer')
    const newcomer = await signUp(db, 'newcomer')
    await acceptInvite(db, newcomer, used.token)
    expect((await getInvite(outsider, used.token))[0]?.status).toBe('used')
    expect((await getInvite(newcomer, used.token))[0]).toMatchObject({
      status: 'used',
      already_member: true,
    })

    const valid = await createInvite(db, owner, trip, 'editor')
    expect((await getInvite(viewer, valid.token))[0]).toMatchObject({
      status: 'valid',
      already_member: true,
    })
    expect((await getInvite(owner, valid.token))[0]).toMatchObject({ already_member: true })
  })

  it('token inexistente, malformado ou nulo devolve zero linhas', async () => {
    const { outsider } = await setup()
    for (const token of [unknownToken(), 'abc', '', 'X'.repeat(64)]) {
      expect(await getInvite(outsider, token)).toEqual([])
    }
    expect(await queryAs(db, outsider, 'select * from public.get_trip_invite(null)')).toEqual([])
  })
})

describe('accept_trip_invite', () => {
  it.each(['editor', 'viewer'] as const)(
    'sucesso: vira %s, accepted_* preenchidos e passa a ver a viagem',
    async (role) => {
      const { owner, outsider, trip } = await setup()
      const invite = await createInvite(db, owner, trip, role)

      expect(
        await queryAs(db, outsider, 'select id from public.trips where id = $1', [trip]),
      ).toEqual([])
      expect(await acceptInvite(db, outsider, invite.token)).toBe(trip)

      expect(await roleOf(trip, outsider)).toBe(role)
      const [state] = await inviteState(invite.invite_id)
      expect(state?.accepted_by).toBe(outsider)
      expect(state?.accepted_at).not.toBeNull()
      expect(state?.revoked_at).toBeNull()
      expect(
        await queryAs(db, outsider, 'select id from public.trips where id = $1', [trip]),
      ).toEqual([{ id: trip }])
    },
  )

  it('convite expirado é recusado', async () => {
    const { owner, outsider, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    await expire(invite.invite_id)
    await expect(acceptInvite(db, outsider, invite.token)).rejects.toMatchObject(
      inviteError('invite_expired'),
    )
    expect(await roleOf(trip, outsider)).toBeUndefined()
    expect((await inviteState(invite.invite_id))[0]?.accepted_at).toBeNull()
  })

  it('convite revogado é recusado', async () => {
    const { owner, outsider, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    expect(await mutateAs(db, owner, revokeSql, [invite.invite_id])).toBe(1)
    await expect(acceptInvite(db, outsider, invite.token)).rejects.toMatchObject(
      inviteError('invite_revoked'),
    )
    expect(await roleOf(trip, outsider)).toBeUndefined()
  })

  it('uso único: segundo usuário com o mesmo token recebe invite_used', async () => {
    const { owner, outsider, trip } = await setup()
    const second = await signUp(db, 'second')
    const invite = await createInvite(db, owner, trip, 'editor')
    await acceptInvite(db, outsider, invite.token)
    await expect(acceptInvite(db, second, invite.token)).rejects.toMatchObject(
      inviteError('invite_used'),
    )
    expect(await roleOf(trip, second)).toBeUndefined()
    expect((await inviteState(invite.invite_id))[0]?.accepted_by).toBe(outsider)
  })

  it('token inexistente ou malformado: invite_not_found', async () => {
    const { outsider } = await setup()
    for (const token of [unknownToken(), 'abc', '']) {
      await expect(acceptInvite(db, outsider, token)).rejects.toMatchObject(
        inviteError('invite_not_found'),
      )
    }
  })

  it('já membro: already_member, papel inalterado e convite NÃO consumido', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'editor')

    await expect(acceptInvite(db, viewer, invite.token)).rejects.toMatchObject(
      inviteError('already_member'),
    )
    expect(await roleOf(trip, viewer)).toBe('viewer')
    expect(await inviteState(invite.invite_id)).toEqual([
      { accepted_at: null, accepted_by: null, revoked_at: null },
    ])
    // O convite segue válido para outra pessoa.
    expect(await acceptInvite(db, outsider, invite.token)).toBe(trip)
    expect(await roleOf(trip, outsider)).toBe('editor')
  })

  it('owner não aceita convite da própria viagem para mudar de papel', async () => {
    const { owner, trip } = await setup()
    for (const role of ['editor', 'viewer'] as const) {
      const invite = await createInvite(db, owner, trip, role)
      await expect(acceptInvite(db, owner, invite.token)).rejects.toMatchObject(
        inviteError('already_member'),
      )
      expect((await inviteState(invite.invite_id))[0]?.accepted_at).toBeNull()
    }
    expect(await roleOf(trip, owner)).toBe('owner')
  })

  it('ex-membro que saiu pode voltar com um convite novo', async () => {
    const { owner, viewer, trip } = await setup()
    expect(
      await mutateAs(
        db,
        viewer,
        'delete from public.trip_members where trip_id = $1 and user_id = $2',
        [trip, viewer],
      ),
    ).toBe(1)
    const invite = await createInvite(db, owner, trip, 'editor')
    expect(await acceptInvite(db, viewer, invite.token)).toBe(trip)
    expect(await roleOf(trip, viewer)).toBe('editor')
  })

  // PENDÊNCIA: teste de concorrência real (duas conexões abrindo transações ao mesmo tempo
  // e aceitando o mesmo token) no Postgres local do Supabase CLI. O PGlite tem uma única
  // conexão, então os dois testes abaixo cobrem só a serialização e o predicado do UPDATE.
  it('serialização na mesma conexão: dois aceites do mesmo token, só um sucede', async () => {
    const { owner, trip } = await setup()
    const u1 = await signUp(db, 'race1')
    const u2 = await signUp(db, 'race2')
    const invite = await createInvite(db, owner, trip, 'viewer')

    const results = await Promise.allSettled([
      acceptInvite(db, u1, invite.token),
      acceptInvite(db, u2, invite.token),
    ])
    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0]?.status === 'rejected' && rejected[0].reason).toMatchObject(
      inviteError('invite_used'),
    )

    const members = await superSelect<{ user_id: string }>(
      'select user_id from public.trip_members where trip_id = $1 and user_id in ($2, $3)',
      [trip, u1, u2],
    )
    expect(members).toHaveLength(1)
    expect((await inviteState(invite.invite_id))[0]?.accepted_by).toBe(members[0]?.user_id)
  })

  it('predicado do UPDATE condicional: não consome convite já aceito ou revogado', async () => {
    // Reproduz, como superuser, o UPDATE final do aceite contra linhas que outra
    // transação já aceitou/revogou: nenhuma linha é afetada (o RPC então aborta).
    const { owner, outsider, trip } = await setup()
    const accepted = await createInvite(db, owner, trip, 'viewer')
    await acceptInvite(db, outsider, accepted.token)
    const revoked = await createInvite(db, owner, trip, 'viewer')
    await mutateAs(db, owner, revokeSql, [revoked.invite_id])
    const intruder = await signUp(db, 'intruder')

    for (const id of [accepted.invite_id, revoked.invite_id]) {
      const result = await db.query(
        `update public.trip_invites i set accepted_at = now(), accepted_by = $2
          where i.id = $1 and i.accepted_at is null and i.revoked_at is null`,
        [id, intruder],
      )
      expect(result.affectedRows).toBe(0)
    }

    // Sem duas conexões no PGlite, a trava e o predicado do RPC são conferidos no código-fonte
    // da função (tolerante a espaços, quebras de linha e maiúsculas).
    const [def] = await superSelect<{ src: string }>(
      "select prosrc as src from pg_proc where oid = 'public.accept_trip_invite(text)'::regprocedure",
    )
    const src = (def?.src ?? '').toLowerCase().replace(/\s+/g, ' ')
    expect(src).toMatch(/from public\.trip_invites i where i\.token_hash = [^;]* for update ?;/)
    expect(src).toMatch(
      /update public\.trip_invites i set [^;]* where i\.id = [^;]*i\.accepted_at is null and i\.revoked_at is null ?;/,
    )
  })
})

describe('revogação', () => {
  it('só o owner revoga, e só convite pendente', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')

    for (const user of [editor, viewer, outsider]) {
      expect(await mutateAs(db, user, revokeSql, [invite.invite_id])).toBe(0)
    }
    expect((await inviteState(invite.invite_id))[0]?.revoked_at).toBeNull()

    expect(await mutateAs(db, owner, revokeSql, [invite.invite_id])).toBe(1)
    const revokedAt = (await inviteState(invite.invite_id))[0]?.revoked_at
    expect(revokedAt).not.toBeNull()

    // Não "desrevoga" nem revoga de novo (a linha já não passa no USING).
    expect(
      await mutateAs(db, owner, 'update public.trip_invites set revoked_at = null where id = $1', [
        invite.invite_id,
      ]),
    ).toBe(0)
    expect(await mutateAs(db, owner, revokeSql, [invite.invite_id])).toBe(0)
    expect((await inviteState(invite.invite_id))[0]?.revoked_at).toEqual(revokedAt)
  })

  it('não revoga convite já aceito', async () => {
    const { owner, outsider, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    await acceptInvite(db, outsider, invite.token)
    expect(await mutateAs(db, owner, revokeSql, [invite.invite_id])).toBe(0)
    expect((await inviteState(invite.invite_id))[0]?.revoked_at).toBeNull()
    expect(await roleOf(trip, outsider)).toBe('viewer')
  })

  it('update que não revoga é barrado pela WITH CHECK', async () => {
    const { owner, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    await expect(
      mutateAs(db, owner, 'update public.trip_invites set revoked_at = null where id = $1', [
        invite.invite_id,
      ]),
    ).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('revoked_at é sempre o horário do servidor', async () => {
    const { owner, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    expect(
      await mutateAs(
        db,
        owner,
        "update public.trip_invites set revoked_at = '2000-01-01' where id = $1",
        [invite.invite_id],
      ),
    ).toBe(1)
    const rows = await superSelect<{ recent: boolean }>(
      "select revoked_at > now() - interval '1 minute' as recent from public.trip_invites where id = $1",
      [invite.invite_id],
    )
    expect(rows).toEqual([{ recent: true }])
  })

  it('owner de outra viagem não revoga', async () => {
    const { owner, trip } = await setup()
    const other = await signUp(db, 'other')
    await createTrip(db, other)
    const invite = await createInvite(db, owner, trip, 'viewer')
    expect(await mutateAs(db, other, revokeSql, [invite.invite_id])).toBe(0)
  })
})

describe('ciclo de vida e constraints', () => {
  it('apagar a viagem apaga os convites (cascade)', async () => {
    const { owner, trip } = await setup()
    await createInvite(db, owner, trip, 'viewer')
    expect(
      await superSelect('select 1 from public.trip_invites where trip_id = $1', [trip]),
    ).not.toHaveLength(0)
    expect(await mutateAs(db, owner, 'delete from public.trips where id = $1', [trip])).toBe(1)
    expect(
      await superSelect('select 1 from public.trip_invites where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })

  it('excluir a conta de quem aceitou não falha: accepted_by vira null e o convite segue usado', async () => {
    const { owner, outsider, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    await acceptInvite(db, outsider, invite.token)

    await db.query('delete from auth.users where id = $1', [outsider])

    const [state] = await inviteState(invite.invite_id)
    expect(state?.accepted_by).toBeNull()
    expect(state?.accepted_at).not.toBeNull()
    const someone = await signUp(db, 'someone')
    expect((await getInvite(someone, invite.token))[0]?.status).toBe('used')
    await expect(acceptInvite(db, someone, invite.token)).rejects.toMatchObject(
      inviteError('invite_used'),
    )
  })

  it('CHECKs: não aceito e revogado ao mesmo tempo; accepted_by exige accepted_at; papel ≠ owner', async () => {
    const { owner, outsider, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    for (const set of [
      'accepted_at = now(), revoked_at = now()',
      `accepted_by = '${outsider}'`,
      "role = 'owner'",
      "token_hash = 'nao-e-hash'",
      'expires_at = created_at',
    ]) {
      await expect(
        db.query(`update public.trip_invites set ${set} where id = $1`, [invite.invite_id]),
      ).rejects.toMatchObject({ code: '23514' })
    }
  })
})

describe('anon', () => {
  it('não lê trip_invites e não executa nenhuma RPC de convite', async () => {
    const { owner, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    await expect(queryAsAnon(db, 'select id from public.trip_invites')).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    for (const [sql, params] of [
      ['select * from public.create_trip_invite($1, $2)', [trip, 'viewer']],
      ['select * from public.get_trip_invite($1)', [invite.token]],
      ['select public.accept_trip_invite($1)', [invite.token]],
    ] as const) {
      await expect(queryAsAnon(db, sql, [...params])).rejects.toMatchObject(PERMISSION_DENIED)
    }
  })
})

describe('funções de convite', () => {
  it('são SECURITY DEFINER com search_path vazio e EXECUTE só para authenticated', async () => {
    const rows = await superSelect<{
      name: string
      definer: boolean
      empty_path: boolean
      anon: boolean
      authenticated: boolean
      public_role: boolean
    }>(
      `select p.proname as name,
              p.prosecdef as definer,
              'search_path=""' = any (coalesce(p.proconfig, '{}')) as empty_path,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
              exists (
                select 1 from aclexplode(p.proacl) a
                where a.grantee = 0 and a.privilege_type = 'EXECUTE'
              ) as public_role
         from pg_proc p
        where p.oid in (
          'public.create_trip_invite(uuid, public.trip_role)'::regprocedure,
          'public.get_trip_invite(text)'::regprocedure,
          'public.accept_trip_invite(text)'::regprocedure
        )
        order by 1`,
    )
    const expected = {
      definer: true,
      empty_path: true,
      anon: false,
      authenticated: true,
      public_role: false,
    }
    expect(rows).toEqual([
      { name: 'accept_trip_invite', ...expected },
      { name: 'create_trip_invite', ...expected },
      { name: 'get_trip_invite', ...expected },
    ])
  })

  it('nenhuma função SECURITY DEFINER do banco fica sem search_path vazio', async () => {
    const rows = await superSelect<{ name: string }>(
      `select p.oid::regprocedure::text as name
         from pg_proc p
        where p.prosecdef
          and p.pronamespace not in ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)
          and not ('search_path=""' = any (coalesce(p.proconfig, '{}')))`,
    )
    expect(rows).toEqual([])
  })

  it('trip_invites tem RLS habilitada', async () => {
    const rows = await superSelect<{ rls: boolean }>(
      "select relrowsecurity as rls from pg_class where oid = 'public.trip_invites'::regclass",
    )
    expect(rows).toEqual([{ rls: true }])
  })
})
describe('get_trip_invite: dados só para convite válido ou membro (M1)', () => {
  const hidden = {
    trip_id: null,
    trip_title: null,
    trip_destination: null,
    start_date: null,
    end_date: null,
    invited_by_name: null,
  }

  async function invitesInEveryState(owner: string, trip: string) {
    const expired = await createInvite(db, owner, trip, 'viewer')
    await expire(expired.invite_id)
    const revoked = await createInvite(db, owner, trip, 'editor')
    expect(await mutateAs(db, owner, revokeSql, [revoked.invite_id])).toBe(1)
    const used = await createInvite(db, owner, trip, 'viewer')
    await acceptInvite(db, await signUp(db, 'consumer'), used.token)
    return [
      ['expired', expired.token, 'viewer'],
      ['revoked', revoked.token, 'editor'],
      ['used', used.token, 'viewer'],
    ] as const
  }

  it('não membro: status/role/already_member, sem dados da viagem', async () => {
    const { owner, outsider, trip } = await setup()
    for (const [status, token, role] of await invitesInEveryState(owner, trip)) {
      expect(await getInvite(outsider, token)).toEqual([
        { ...hidden, role, status, already_member: false },
      ])
    }
  })

  it('membro continua vendo os dados da viagem', async () => {
    const { owner, viewer, trip } = await setup()
    for (const [status, token, role] of await invitesInEveryState(owner, trip)) {
      expect(await getInvite(viewer, token)).toEqual([
        {
          trip_id: trip,
          trip_title: 'Patagônia',
          trip_destination: 'El Chaltén',
          start_date: expect.anything(),
          end_date: expect.anything(),
          role,
          invited_by_name: 'Olívia Owner',
          status,
          already_member: true,
        },
      ])
    }
  })
})

describe('limite de convites pendentes (M2)', () => {
  /** Cria `count` convites pendentes como superuser (mais rápido que a RPC). */
  async function seedPending(trip: string, owner: string, count: number) {
    await db.query(
      `insert into public.trip_invites (trip_id, role, token_hash, created_by)
       select $1, 'viewer', encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), $2
       from generate_series(1, $3)`,
      [trip, owner, count],
    )
  }

  const pendingIds = (trip: string) =>
    superSelect<{ id: string }>(
      `select id from public.trip_invites
        where trip_id = $1 and accepted_at is null and revoked_at is null and expires_at > now()
        order by id`,
      [trip],
    )

  it('50 pendentes por viagem; revogar ou expirar libera vaga; aceitos não contam', async () => {
    const { owner, trip } = await setup() // 2 convites já aceitos no setup
    await seedPending(trip, owner, 49)
    // 50º pendente, ainda dentro do limite.
    await expect(createInvite(db, owner, trip, 'viewer')).resolves.toMatchObject({
      token: expect.any(String),
    })
    expect(await pendingIds(trip)).toHaveLength(50)

    const tooMany = inviteError('too_many_pending_invites')
    await expect(createInviteRaw(owner, trip, 'viewer')).rejects.toMatchObject(tooMany)
    expect(await pendingIds(trip)).toHaveLength(50)

    const [first, second] = await pendingIds(trip)
    expect(await mutateAs(db, owner, revokeSql, [first?.id])).toBe(1)
    await expect(createInvite(db, owner, trip, 'editor')).resolves.toBeDefined()
    await expect(createInviteRaw(owner, trip, 'viewer')).rejects.toMatchObject(tooMany)

    await expire(second?.id ?? '')
    await expect(createInvite(db, owner, trip, 'editor')).resolves.toBeDefined()
    await expect(createInviteRaw(owner, trip, 'viewer')).rejects.toMatchObject(tooMany)
  })

  it('o limite é por viagem', async () => {
    const { owner, trip } = await setup()
    await seedPending(trip, owner, 50)
    await expect(createInviteRaw(owner, trip, 'viewer')).rejects.toMatchObject(
      inviteError('too_many_pending_invites'),
    )
    const otherTrip = await createTrip(db, owner)
    await expect(createInvite(db, owner, otherTrip, 'viewer')).resolves.toBeDefined()
  })
})

describe('convite de quem deixou de ser owner (B1)', () => {
  /** Transfere a posse como superuser (não há RPC de transferência ainda). */
  async function transferOwnership(trip: string, from: string, to: string) {
    await db.transaction(async (tx) => {
      await tx.query(
        "update public.trip_members set role = 'editor' where trip_id = $1 and user_id = $2",
        [trip, from],
      )
      await tx.query(
        "update public.trip_members set role = 'owner' where trip_id = $1 and user_id = $2",
        [trip, to],
      )
    })
  }

  it('convite criado pelo ex-owner vale como revogado; o do novo owner funciona', async () => {
    const { owner, editor, outsider, trip } = await setup()
    const oldInvite = await createInvite(db, owner, trip, 'viewer')
    await transferOwnership(trip, owner, editor)

    expect(await getInvite(outsider, oldInvite.token)).toEqual([
      {
        trip_id: null,
        trip_title: null,
        trip_destination: null,
        start_date: null,
        end_date: null,
        invited_by_name: null,
        role: 'viewer',
        status: 'revoked',
        already_member: false,
      },
    ])
    await expect(acceptInvite(db, outsider, oldInvite.token)).rejects.toMatchObject(
      inviteError('invite_revoked'),
    )
    expect(await roleOf(trip, outsider)).toBeUndefined()
    expect((await inviteState(oldInvite.invite_id))[0]?.accepted_at).toBeNull()

    // O ex-owner também não cria convites novos; o novo owner cria e o convite funciona.
    await expect(createInviteRaw(owner, trip, 'viewer')).rejects.toMatchObject(NOT_OWNER)
    const newInvite = await createInvite(db, editor, trip, 'viewer')
    expect(await acceptInvite(db, outsider, newInvite.token)).toBe(trip)
  })
})

describe('token_hash inacessível por outros caminhos (B4)', () => {
  it('returning, where e order by com token_hash são negados ao owner', async () => {
    const { owner, trip } = await setup()
    const invite = await createInvite(db, owner, trip, 'viewer')
    const hash = sha256Hex(invite.token)

    const attempts: [string, unknown[]][] = [
      [
        'update public.trip_invites set revoked_at = now() where id = $1 returning token_hash',
        [invite.invite_id],
      ],
      [
        'update public.trip_invites set revoked_at = now() where id = $1 returning *',
        [invite.invite_id],
      ],
      ['update public.trip_invites set revoked_at = now() where token_hash = $1', [hash]],
      ['select id from public.trip_invites where trip_id = $1 order by token_hash', [trip]],
    ]
    for (const [sql, params] of attempts) {
      await expect(queryAs(db, owner, sql, params)).rejects.toMatchObject(PERMISSION_DENIED)
    }
    // Nenhuma tentativa revogou o convite.
    expect((await inviteState(invite.invite_id))[0]?.revoked_at).toBeNull()
  })
})

describe('get_trip_invite só por POST (B2)', () => {
  it('é VOLATILE (PostgREST recusa GET, que poria o token na URL)', async () => {
    const rows = await superSelect<{ volatility: string }>(
      "select provolatile as volatility from pg_proc where oid = 'public.get_trip_invite(text)'::regprocedure",
    )
    expect(rows).toEqual([{ volatility: 'v' }])
  })
})
