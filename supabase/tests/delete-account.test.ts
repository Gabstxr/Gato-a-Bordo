// @vitest-environment node
/**
 * Excluir conta (20261206000001_delete_account.sql): o DELETE em auth.users (feito pela Edge
 * Function delete-account com a Admin API) dispara public.handle_deleted_user, que
 * transfere ou apaga as viagens, tira a pessoa das viagens sem movimentação e apaga ou
 * anonimiza o perfil. Os saldos dos outros membros não podem mudar.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addMember,
  createInvite,
  createTestDb,
  createTrip,
  mutateAs,
  queryAs,
  signUp,
} from './harness.ts'

const PERMISSION_DENIED = { code: '42501', message: expect.stringMatching(/permission denied/) }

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

/** O que a Admin API do Auth faz: apaga a linha de auth.users (contexto de servidor). */
async function deleteAccount(userId: string): Promise<void> {
  await db.query('delete from auth.users where id = $1', [userId])
}

async function createExpense(
  actor: string,
  trip: string,
  paidBy: string,
  splits: { user_id: string; amount_cents: number }[],
  household: string | null = null,
): Promise<string> {
  const amount = splits.reduce((sum, split) => sum + split.amount_cents, 0)
  const rows = await queryAs<{ id: string }>(
    db,
    actor,
    'select public.create_expense($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9) as id',
    [
      trip,
      paidBy,
      amount,
      'Jantar',
      'alimentacao',
      '2027-01-12',
      'by_amount',
      JSON.stringify(splits),
      household,
    ],
  )
  const id = rows[0]?.id
  if (id === undefined) throw new Error('create_expense não devolveu id')
  return id
}

/** Acerto registrado pelo recebedor (já nasce confirmado e entra no saldo). */
async function createSettlement(from: string, to: string, trip: string, cents: number) {
  await mutateAs(
    db,
    to,
    `insert into public.settlements (trip_id, from_user_id, to_user_id, amount_cents, paid_at)
     values ($1, $2, $3, $4, '2027-01-15')`,
    [trip, from, to, cents],
  )
}

/** Saldo de cada pessoa: pagou − partes + acertos confirmados pagos − recebidos. */
async function balances(trip: string): Promise<Record<string, number>> {
  const rows = await superSelect<{ user_id: string; net: string }>(
    `select m.user_id,
            coalesce((select sum(e.amount_cents) from public.expenses e
                       where e.trip_id = m.trip_id and e.paid_by = m.user_id), 0)
          - coalesce((select sum(s.amount_cents) from public.expense_splits s
                       where s.trip_id = m.trip_id and s.user_id = m.user_id), 0)
          + coalesce((select sum(st.amount_cents) from public.settlements st
                       where st.trip_id = m.trip_id and st.from_user_id = m.user_id
                         and st.confirmed_at is not null), 0)
          - coalesce((select sum(st.amount_cents) from public.settlements st
                       where st.trip_id = m.trip_id and st.to_user_id = m.user_id
                         and st.confirmed_at is not null), 0) as net
       from public.trip_members m
      where m.trip_id = $1`,
    [trip],
  )
  return Object.fromEntries(rows.map((row) => [row.user_id, Number(row.net)]))
}

/** Membros por papel (ordem do enum: owner, editor, viewer). */
const members = (trip: string) =>
  superSelect<{ user_id: string; role: string }>(
    'select user_id, role from public.trip_members where trip_id = $1 order by role, user_id',
    [trip],
  )

const profile = (id: string) =>
  superSelect<{ display_name: string; avatar_url: string | null; deleted: boolean }>(
    'select display_name, avatar_url, deleted_at is not null as deleted from public.profiles where id = $1',
    [id],
  )

const tripRow = (id: string) =>
  superSelect<{ created_by: string }>('select created_by from public.trips where id = $1', [id])

describe('viagem criada pela pessoa, com outros membros', () => {
  it('passa para o editor mais antigo, mesmo com viewer que entrou antes', async () => {
    const owner = await signUp(db, 'owner')
    const viewer = await signUp(db, 'viewer')
    const editor1 = await signUp(db, 'editor1')
    const editor2 = await signUp(db, 'editor2')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, viewer, 'viewer')
    await addMember(db, owner, trip, editor1, 'editor')
    await addMember(db, owner, trip, editor2, 'editor')
    await createInvite(db, owner, trip, 'viewer')
    await mutateAs(db, owner, 'insert into public.trip_places (trip_id, name) values ($1, $2)', [
      trip,
      'Museu',
    ])

    await deleteAccount(owner)

    expect(await members(trip)).toEqual([
      { user_id: editor1, role: 'owner' },
      { user_id: editor2, role: 'editor' },
      { user_id: viewer, role: 'viewer' },
    ])
    expect(await tripRow(trip)).toEqual([{ created_by: editor1 }])
    // Sem movimentação: o perfil some e a autoria do lugar vira null.
    expect(await profile(owner)).toEqual([])
    expect(
      await superSelect('select created_by from public.trip_places where trip_id = $1', [trip]),
    ).toEqual([{ created_by: null }])
    expect(
      await superSelect('select 1 from public.trip_invites where trip_id = $1', [trip]),
    ).toEqual([])

    // O novo owner manda na viagem pela API.
    expect(
      await mutateAs(db, editor1, 'update public.trips set title = $1 where id = $2', [
        'Nova dona',
        trip,
      ]),
    ).toBe(1)
  })

  it('sem editor, passa para o viewer mais antigo', async () => {
    const owner = await signUp(db, 'owner')
    const first = await signUp(db, 'first')
    const second = await signUp(db, 'second')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, first, 'viewer')
    await addMember(db, owner, trip, second, 'viewer')

    await deleteAccount(owner)

    expect(await members(trip)).toEqual([
      { user_id: first, role: 'owner' },
      { user_id: second, role: 'viewer' },
    ])
    expect(await tripRow(trip)).toEqual([{ created_by: first }])
  })

  it('membro (não owner) sem movimentação só sai da viagem', async () => {
    const owner = await signUp(db, 'owner')
    const editor = await signUp(db, 'editor')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, editor, 'editor')

    await deleteAccount(editor)

    expect(await members(trip)).toEqual([{ user_id: owner, role: 'owner' }])
    expect(await profile(editor)).toEqual([])
  })
})

describe('viagem só da pessoa', () => {
  it('é apagada com tudo dela', async () => {
    const owner = await signUp(db, 'solo')
    const trip = await createTrip(db, owner)
    await createExpense(owner, trip, owner, [{ user_id: owner, amount_cents: 900 }])
    await mutateAs(db, owner, 'insert into public.trip_places (trip_id, name) values ($1, $2)', [
      trip,
      'Praia',
    ])

    await deleteAccount(owner)

    expect(await superSelect('select 1 from public.trips where id = $1', [trip])).toEqual([])
    for (const table of ['trip_members', 'expenses', 'expense_splits', 'trip_places']) {
      expect(await superSelect(`select 1 from public.${table} where trip_id = $1`, [trip])).toEqual(
        [],
      )
    }
    expect(await profile(owner)).toEqual([])
  })

  it('viagem em que só sobrou outra conta excluída também é apagada', async () => {
    const owner = await signUp(db, 'owner')
    const ghost = await signUp(db, 'ghost')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, ghost, 'editor')
    await createExpense(owner, trip, ghost, [{ user_id: owner, amount_cents: 500 }])
    await deleteAccount(ghost)
    expect(await profile(ghost)).toMatchObject([{ deleted: true }])

    await deleteAccount(owner)

    expect(await superSelect('select 1 from public.trips where id = $1', [trip])).toEqual([])
    expect(await profile(owner)).toEqual([])
  })
})

describe('pessoa com histórico financeiro', () => {
  it('perfil anonimizado, fica como viewer e os saldos dos outros não mudam', async () => {
    const owner = await signUp(db, 'owner')
    const leaver = await signUp(db, 'leaver')
    const friend = await signUp(db, 'friend')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, leaver, 'editor')
    await addMember(db, owner, trip, friend, 'viewer')
    await createExpense(owner, trip, leaver, [
      { user_id: owner, amount_cents: 1000 },
      { user_id: leaver, amount_cents: 1000 },
      { user_id: friend, amount_cents: 1000 },
    ])
    await createExpense(owner, trip, owner, [
      { user_id: leaver, amount_cents: 700 },
      { user_id: friend, amount_cents: 300 },
    ])
    await createSettlement(friend, leaver, trip, 500)
    await createSettlement(leaver, owner, trip, 200)
    const before = await balances(trip)

    await deleteAccount(leaver)

    expect(await balances(trip)).toEqual(before)
    expect(await profile(leaver)).toEqual([
      { display_name: 'Conta excluída', avatar_url: null, deleted: true },
    ])
    expect(await members(trip)).toContainEqual({ user_id: leaver, role: 'viewer' })
    // Os outros continuam vendo o nome anonimizado.
    expect(
      await queryAs(db, friend, 'select display_name from public.profiles where id = $1', [leaver]),
    ).toEqual([{ display_name: 'Conta excluída' }])
  })

  it('owner com histórico: viagem transferida, ele fica como viewer e os saldos não mudam', async () => {
    const owner = await signUp(db, 'owner')
    const editor = await signUp(db, 'editor')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, editor, 'editor')
    await createExpense(owner, trip, owner, [
      { user_id: owner, amount_cents: 400 },
      { user_id: editor, amount_cents: 600 },
    ])
    // Outra viagem, só dele e sem histórico: some.
    const solo = await createTrip(db, owner)
    const before = await balances(trip)

    await deleteAccount(owner)

    expect(await balances(trip)).toEqual(before)
    expect(await members(trip)).toEqual([
      { user_id: editor, role: 'owner' },
      { user_id: owner, role: 'viewer' },
    ])
    expect(await tripRow(trip)).toEqual([{ created_by: editor }])
    expect(await tripRow(solo)).toEqual([])
    expect(await profile(owner)).toMatchObject([{ display_name: 'Conta excluída', deleted: true }])
  })

  it('só é de núcleo com despesa conjunta paga por outro: fica no núcleo e os saldos não mudam', async () => {
    const owner = await signUp(db, 'owner')
    const partner = await signUp(db, 'partner')
    const leaver = await signUp(db, 'leaver')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, partner, 'editor')
    await addMember(db, owner, trip, leaver, 'viewer')
    const [household] = await queryAs<{ id: string }>(
      db,
      owner,
      "insert into public.trip_households (trip_id, name, kind) values ($1, 'Casa', 'family') returning id",
      [trip],
    )
    if (household === undefined) throw new Error('núcleo não criado')
    for (const user of [partner, leaver]) {
      await mutateAs(
        db,
        owner,
        'update public.trip_members set household_id = $1 where trip_id = $2 and user_id = $3',
        [household.id, trip, user],
      )
    }
    await createExpense(owner, trip, partner, [{ user_id: owner, amount_cents: 800 }], household.id)
    const before = await balances(trip)

    await deleteAccount(leaver)

    expect(await balances(trip)).toEqual(before)
    expect(
      await superSelect('select user_id from public.trip_members where household_id = $1', [
        household.id,
      ]),
    ).toHaveLength(2)
    expect(await members(trip)).toContainEqual({ user_id: leaver, role: 'viewer' })
    expect(await profile(leaver)).toMatchObject([{ display_name: 'Conta excluída', deleted: true }])
  })

  it('sai das viagens sem movimentação e fica só nas com movimentação', async () => {
    const owner = await signUp(db, 'owner')
    const person = await signUp(db, 'person')
    const withFinance = await createTrip(db, owner)
    const withoutFinance = await createTrip(db, owner)
    await addMember(db, owner, withFinance, person, 'editor')
    await addMember(db, owner, withoutFinance, person, 'editor')
    await createExpense(owner, withFinance, owner, [{ user_id: person, amount_cents: 100 }])

    await deleteAccount(person)

    expect(await members(withFinance)).toContainEqual({ user_id: person, role: 'viewer' })
    expect(await members(withoutFinance)).toEqual([{ user_id: owner, role: 'owner' }])
  })
})

describe('não autorizado', () => {
  it('usuário autenticado não apaga auth.users, nem o próprio nem o de outro', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    for (const target of [a, b]) {
      await expect(
        mutateAs(db, a, 'delete from auth.users where id = $1', [target]),
      ).rejects.toMatchObject(PERMISSION_DENIED)
    }
    expect(
      await superSelect('select 1 from public.profiles where id in ($1, $2)', [a, b]),
    ).toHaveLength(2)
  })

  it('não preenche deleted_at nem chama a função do trigger', async () => {
    const a = await signUp(db, 'a')
    await expect(
      mutateAs(db, a, 'update public.profiles set deleted_at = now() where id = $1', [a]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    expect(
      await superSelect<{ anon: boolean; auth: boolean }>(
        `select has_function_privilege('anon', 'public.handle_deleted_user()', 'execute') as anon,
                has_function_privilege('authenticated', 'public.handle_deleted_user()', 'execute') as auth`,
      ),
    ).toEqual([{ anon: false, auth: false }])
  })

  it('a função do trigger é SECURITY DEFINER com search_path vazio', async () => {
    expect(
      await superSelect<{ definer: boolean; config: string[] }>(
        `select prosecdef as definer, proconfig as config from pg_proc
          where oid = 'public.handle_deleted_user()'::regprocedure`,
      ),
    ).toEqual([{ definer: true, config: ['search_path=""'] }])
  })
})
