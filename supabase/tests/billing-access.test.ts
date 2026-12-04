// @vitest-environment node
/** Plano pago e limite de pessoas por viagem (20261210000001_billing_access.sql). */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  acceptInvite,
  createInvite,
  createTestDb,
  createTrip,
  mutateAs,
  queryAs,
  queryAsAnon,
  signUp,
} from './harness.ts'

const TRIP_FULL = { code: 'P0001', message: 'trip_full' }
const PERMISSION_DENIED = { code: '42501', message: expect.stringMatching(/permission denied/) }
const FUTURE = '2099-01-01T03:00:00Z'
const PAST = '2020-01-01T03:00:00Z'

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

const setEnforced = (since: string | null) =>
  db.query('update private.billing_settings set enforced_since = $1', [since])

/** Ligado desde o passado: toda viagem criada no teste entra na regra. */
beforeEach(async () => {
  await setEnforced(PAST)
})

async function notice(userId: string, version: number, accessUntil: string | null) {
  return db.transaction(async (tx) => {
    await tx.exec('set local role service_role')
    const { rows } = await tx.query<{ ok: boolean }>(
      'select public.apply_billing_notice($1, $2, $3) as ok',
      [userId, version, accessUntil],
    )
    return rows[0]?.ok
  })
}

async function join(owner: string, trip: string, user?: string): Promise<string> {
  const person = user ?? (await signUp(db, 'pessoa'))
  await acceptInvite(db, person, (await createInvite(db, owner, trip, 'editor')).token)
  return person
}

/** Viagem com `size` pessoas (a primeira é a dona). */
async function tripWith(size: number) {
  const owner = await signUp(db, 'dona')
  const trip = await createTrip(db, owner)
  const guests: string[] = []
  for (let i = 1; i < size; i += 1) guests.push(await join(owner, trip))
  return { owner, trip, guests }
}

async function memberCount(trip: string) {
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.trip_members where trip_id = $1',
    [trip],
  )
  return rows[0]?.n
}

describe('desligado (como nasce)', () => {
  it('a migration não liga a cobrança', async () => {
    const fresh = await createTestDb()
    const { rows } = await fresh.query('select * from private.billing_settings')
    await fresh.close()
    expect(rows).toEqual([{ id: true, enforced_since: null, free_members: 6, paid_members: 30 }])
  }, 60_000)

  it('não limita pessoas', async () => {
    await setEnforced(null)
    const { trip } = await tripWith(8)
    expect(await memberCount(trip)).toBe(8)
  })
})

describe('limite grátis', () => {
  it('cabem 6; não dá para convidar a sétima', async () => {
    const { owner, trip } = await tripWith(6)
    expect(await memberCount(trip)).toBe(6)
    await expect(createInvite(db, owner, trip, 'viewer')).rejects.toMatchObject(TRIP_FULL)
  })

  it('convites pendentes ocupam vaga; cancelar libera', async () => {
    const { owner, trip } = await tripWith(4)
    await createInvite(db, owner, trip, 'editor')
    const second = await createInvite(db, owner, trip, 'editor')
    await expect(createInvite(db, owner, trip, 'editor')).rejects.toMatchObject(TRIP_FULL)
    await mutateAs(db, owner, 'update public.trip_invites set revoked_at = now() where id = $1', [
      second.invite_id,
    ])
    await createInvite(db, owner, trip, 'editor')
  })

  it('convite criado com plano pago não entra depois que ele acaba, e continua valendo', async () => {
    const { owner, trip, guests } = await tripWith(6)
    await notice(owner, 1, FUTURE)
    const { token } = await createInvite(db, owner, trip, 'editor')
    await notice(owner, 2, null)
    const late = await signUp(db, 'atrasada')
    await expect(acceptInvite(db, late, token)).rejects.toMatchObject(TRIP_FULL)
    expect(await memberCount(trip)).toBe(6)
    // Alguém sai: o mesmo convite serve.
    await mutateAs(
      db,
      owner,
      'delete from public.trip_members where trip_id = $1 and user_id = $2',
      [trip, guests[0]],
    )
    await acceptInvite(db, late, token)
    expect(await memberCount(trip)).toBe(6)
  })

  it('quem já é membro continua recebendo already_member, mesmo com a viagem cheia', async () => {
    const { owner, trip, guests } = await tripWith(6)
    await notice(owner, 1, FUTURE)
    const { token } = await createInvite(db, owner, trip, 'editor')
    await notice(owner, 2, null)
    await expect(acceptInvite(db, guests[0] ?? '', token)).rejects.toMatchObject({
      message: 'already_member',
    })
  })

  it('conta excluída que ficou na viagem não ocupa vaga', async () => {
    const { owner, trip, guests } = await tripWith(6)
    await db.query('update public.profiles set deleted_at = now() where id = $1', [guests[0]])
    await join(owner, trip)
    expect(await memberCount(trip)).toBe(7)
  })

  it('viagem criada antes de ligar fica isenta', async () => {
    const { owner, trip } = await tripWith(6)
    await setEnforced(FUTURE)
    await join(owner, trip)
    expect(await memberCount(trip)).toBe(7)
  })

  it('criar viagem continua funcionando', async () => {
    const { trip } = await tripWith(1)
    expect(await memberCount(trip)).toBe(1)
  })
})

describe('plano pago', () => {
  it('uma convidada pagante libera a viagem de quem organiza', async () => {
    const { owner, trip, guests } = await tripWith(6)
    await notice(guests[2] ?? '', 1, FUTURE)
    await join(owner, trip)
    expect(await memberCount(trip)).toBe(7)
  })

  it('quem aceita e já tem plano libera a própria entrada', async () => {
    const { owner, trip } = await tripWith(6)
    await notice(owner, 1, FUTURE)
    const { token } = await createInvite(db, owner, trip, 'editor')
    await notice(owner, 2, null)
    const payer = await signUp(db, 'pagante')
    await notice(payer, 1, FUTURE)
    await acceptInvite(db, payer, token)
    expect(await memberCount(trip)).toBe(7)
  })

  it('acesso vencido vale como grátis, e ninguém é tirado', async () => {
    const { owner, trip } = await tripWith(6)
    await notice(owner, 1, FUTURE)
    await join(owner, trip)
    await notice(owner, 2, PAST)
    expect(await memberCount(trip)).toBe(7)
    await expect(createInvite(db, owner, trip, 'editor')).rejects.toMatchObject(TRIP_FULL)
  })

  it('tem teto próprio', async () => {
    const { owner, trip } = await tripWith(6)
    await notice(owner, 1, FUTURE)
    await db.exec('update private.billing_settings set paid_members = 7')
    try {
      await join(owner, trip)
      await expect(createInvite(db, owner, trip, 'editor')).rejects.toMatchObject(TRIP_FULL)
    } finally {
      await db.exec('update private.billing_settings set paid_members = 30')
    }
  })

  it('plano de quem não está na viagem não conta', async () => {
    const { owner, trip } = await tripWith(6)
    await notice(await signUp(db, 'estranha'), 1, FUTURE)
    await expect(createInvite(db, owner, trip, 'editor')).rejects.toMatchObject(TRIP_FULL)
  })
})

describe('apply_billing_notice', () => {
  const access = async (user: string) =>
    (
      await db.query<{ version: number; open: boolean }>(
        'select version, access_until > now() as open from private.billing_access where user_id = $1',
        [user],
      )
    ).rows

  it('aviso repetido ou mais velho não muda nada', async () => {
    const user = await signUp(db, 'ana')
    expect(await notice(user, 2, FUTURE)).toBe(true)
    expect(await notice(user, 2, PAST)).toBe(false)
    expect(await notice(user, 1, PAST)).toBe(false)
    expect(await access(user)).toEqual([{ version: 2, open: true }])
  })

  it('pessoa que não existe mais: ignora', async () => {
    expect(await notice('00000000-0000-4000-8000-00000000dead', 1, FUTURE)).toBe(false)
  })

  it('o acesso some junto com o login', async () => {
    const user = await signUp(db, 'ana')
    await notice(user, 1, FUTURE)
    await db.query('delete from auth.users where id = $1', [user])
    expect(await access(user)).toEqual([])
  })
})

describe('permissões', () => {
  it('ninguém dá acesso a si mesmo nem lê as tabelas', async () => {
    const user = await signUp(db, 'ana')
    const grant = `select public.apply_billing_notice('${user}', 99, '${FUTURE}')`
    await expect(queryAs(db, user, grant)).rejects.toMatchObject(PERMISSION_DENIED)
    await expect(queryAsAnon(db, grant)).rejects.toMatchObject(PERMISSION_DENIED)
    for (const table of ['billing_access', 'billing_settings']) {
      await expect(queryAs(db, user, `select * from private.${table}`)).rejects.toMatchObject(
        PERMISSION_DENIED,
      )
      await expect(mutateAs(db, user, `delete from private.${table}`)).rejects.toMatchObject(
        PERMISSION_DENIED,
      )
    }
    await expect(
      queryAs(db, user, `select private.trip_member_limit('${user}')`),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })
})
