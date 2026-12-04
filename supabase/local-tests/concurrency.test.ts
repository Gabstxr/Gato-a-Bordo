// @vitest-environment node
/**
 * Concorrência real (PENDENCIAS 1.3): duas conexões no Postgres do Supabase local, com travas de
 * linha de verdade. Cada cenário segura uma transação aberta numa conexão, confirma que a outra
 * ficou esperando a trava (pg_stat_activity) e só então faz o commit.
 *
 * Rodar: Docker Desktop aberto, `npx supabase start` e `npm run test:db-local`.
 */
import type { Sql } from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  asUser,
  assertReady,
  connect,
  session,
  settle,
  signUp,
  waitUntilBlocked,
} from './local-db.ts'

let pool: Sql

beforeAll(async () => {
  pool = connect()
  await assertReady(pool)
}, 30_000)

afterAll(async () => {
  await pool.end()
})

async function createTrip(owner: string): Promise<string> {
  const rows = await asUser(
    pool,
    owner,
    (sql) => sql<{ id: string }[]>`
      insert into public.trips (title, destination, start_date, end_date, currency)
      values ('Concorrência', 'Lisboa', '2027-01-10', '2027-01-20', 'BRL')
      returning id`,
  )
  const id = rows[0]?.id
  if (!id) throw new Error('createTrip sem id')
  return id
}

async function createInvite(owner: string, trip: string, role: 'editor' | 'viewer') {
  const rows = await asUser(
    pool,
    owner,
    (sql) =>
      sql<{ token: string }[]>`select token from public.create_trip_invite(${trip}, ${role})`,
  )
  const token = rows[0]?.token
  if (!token) throw new Error('createInvite sem token')
  return token
}

async function addMember(owner: string, trip: string, user: string, role: 'editor' | 'viewer') {
  const token = await createInvite(owner, trip, role)
  await asUser(pool, user, (sql) => sql`select public.accept_trip_invite(${token})`)
}

/** Owner, editor e viewer numa viagem nova. */
async function setup() {
  const owner = await signUp(pool, 'owner')
  const editor = await signUp(pool, 'editor')
  const trip = await createTrip(owner)
  await addMember(owner, trip, editor, 'editor')
  return { owner, editor, trip }
}

function splits(owner: string, editor: string) {
  return [
    { user_id: owner, amount_cents: 5000 },
    { user_id: editor, amount_cents: 5000 },
  ]
}

async function members(trip: string) {
  return pool<{ user_id: string; role: string }[]>`
    select user_id, role::text from public.trip_members where trip_id = ${trip}`
}

async function expenseCount(trip: string): Promise<number> {
  const rows = await pool<{ n: number }[]>`
    select count(*)::int as n from public.expenses where trip_id = ${trip}`
  return rows[0]?.n ?? -1
}

describe('accept_trip_invite com duas conexões', () => {
  it('duas pessoas aceitam o mesmo convite ao mesmo tempo: só um aceite vale', async () => {
    const owner = await signUp(pool, 'owner')
    const ana = await signUp(pool, 'ana')
    const bruno = await signUp(pool, 'bruno')
    const trip = await createTrip(owner)
    const token = await createInvite(owner, trip, 'editor')

    const first = await session(pool)
    const second = await session(pool)
    try {
      await first.beginAs(ana)
      await first.sql`select public.accept_trip_invite(${token})`

      await second.beginAs(bruno)
      const pending = settle(second.sql`select public.accept_trip_invite(${token})`.execute())
      await waitUntilBlocked(pool, second.pid)

      await first.commit()
      const result = await pending
      await second.rollback()

      expect(result).toMatchObject({ ok: false, code: 'P0001', message: 'invite_used' })
      const rows = await members(trip)
      expect(rows.map((row) => row.user_id).sort()).toEqual([ana, owner].sort())
      const invite = await pool<{ accepted_by: string }[]>`
        select accepted_by from public.trip_invites where trip_id = ${trip}`
      expect(invite[0]?.accepted_by).toBe(ana)
    } finally {
      first.release()
      second.release()
    }
  })
})

describe('limite de pessoas com duas conexões', () => {
  it('duas pessoas disputam a última vaga com convites diferentes: só uma entra', async () => {
    const { owner, trip } = await setup()
    const ana = await signUp(pool, 'ana')
    const bruno = await signUp(pool, 'bruno')
    const tokenA = await createInvite(owner, trip, 'editor')
    const tokenB = await createInvite(owner, trip, 'editor')
    const first = await session(pool)
    const second = await session(pool)
    // Já há duas pessoas: resta uma vaga.
    await pool`update private.billing_settings set enforced_since = '2020-01-01', free_members = 3`
    try {
      await first.beginAs(ana)
      await first.sql`select public.accept_trip_invite(${tokenA})`

      await second.beginAs(bruno)
      const pending = settle(second.sql`select public.accept_trip_invite(${tokenB})`.execute())
      await waitUntilBlocked(pool, second.pid)

      await first.commit()
      const result = await pending
      await second.rollback()

      expect(result).toMatchObject({ ok: false, code: 'P0001', message: 'trip_full' })
      expect(await members(trip)).toHaveLength(3)
    } finally {
      await pool`update private.billing_settings set enforced_since = null, free_members = 6`
      first.release()
      second.release()
    }
  })
})

describe('limite de pessoas e exclusão de conta ao mesmo tempo', () => {
  it('dona exclui a conta enquanto alguém aceita o convite dela: sem deadlock', async () => {
    const { owner, trip } = await setup()
    const ana = await signUp(pool, 'ana')
    const token = await createInvite(owner, trip, 'editor')
    const guest = await session(pool)
    const deletion = await session(pool)
    await pool`update private.billing_settings set enforced_since = '2020-01-01'`
    try {
      // Segura o convite, como o começo do aceite.
      await guest.beginAs(ana)
      await guest.sql`reset role`
      await guest.sql`select 1 from public.trip_invites where trip_id = ${trip} for update`

      await deletion.sql`begin`
      const pending = settle(deletion.sql`delete from auth.users where id = ${owner}`.execute())
      await waitUntilBlocked(pool, deletion.pid)

      await guest.sql`select public.accept_trip_invite(${token})`
      await guest.commit()
      expect((await pending).ok).toBe(true)
      await deletion.commit()
      expect((await members(trip)).some((row) => row.user_id === ana)).toBe(true)
    } finally {
      await pool`update private.billing_settings set enforced_since = null`
      guest.release()
      deletion.release()
    }
  })
})

describe('create_expense e update_expense com troca de papel concorrente', () => {
  it('editor rebaixado a viewer enquanto cria a despesa: a criação espera e é recusada', async () => {
    const { owner, editor, trip } = await setup()
    const downgrade = await session(pool)
    const writer = await session(pool)
    try {
      await downgrade.beginAs(owner)
      await downgrade.sql`
        update public.trip_members set role = 'viewer' where trip_id = ${trip} and user_id = ${editor}`

      await writer.beginAs(editor)
      const pending = settle(
        writer.sql`
          select public.create_expense(${trip}, ${editor}, 10000, 'Jantar', 'alimentacao',
            '2027-01-12', 'by_amount', ${pool.json(splits(owner, editor))}, null, null)`.execute(),
      )
      await waitUntilBlocked(pool, writer.pid)

      await downgrade.commit()
      const result = await pending
      await writer.rollback()

      expect(result).toMatchObject({ ok: false, code: '42501', message: 'not_trip_editor' })
      expect(await expenseCount(trip)).toBe(0)
    } finally {
      downgrade.release()
      writer.release()
    }
  })

  it('despesa sendo criada: o rebaixamento espera o fim e a despesa fica gravada', async () => {
    const { owner, editor, trip } = await setup()
    const writer = await session(pool)
    const downgrade = await session(pool)
    try {
      await writer.beginAs(editor)
      await writer.sql`
        select public.create_expense(${trip}, ${editor}, 10000, 'Jantar', 'alimentacao',
          '2027-01-12', 'by_amount', ${pool.json(splits(owner, editor))}, null, null)`

      await downgrade.beginAs(owner)
      const pending = settle(
        downgrade.sql`
          update public.trip_members set role = 'viewer'
          where trip_id = ${trip} and user_id = ${editor}`.execute(),
      )
      await waitUntilBlocked(pool, downgrade.pid)

      await writer.commit()
      expect((await pending).ok).toBe(true)
      await downgrade.commit()

      expect(await expenseCount(trip)).toBe(1)
      const rows = await members(trip)
      expect(rows.find((row) => row.user_id === editor)?.role).toBe('viewer')
    } finally {
      writer.release()
      downgrade.release()
    }
  })

  it('editor rebaixado enquanto edita a despesa: a edição espera e é recusada', async () => {
    const { owner, editor, trip } = await setup()
    const created = await asUser(
      pool,
      editor,
      (sql) => sql<{ id: string }[]>`
        select public.create_expense(${trip}, ${editor}, 10000, 'Jantar', 'alimentacao',
          '2027-01-12', 'by_amount', ${pool.json(splits(owner, editor))}, null, null) as id`,
    )
    const expense = created[0]?.id
    if (!expense) throw new Error('sem despesa')

    const downgrade = await session(pool)
    const writer = await session(pool)
    try {
      await downgrade.beginAs(owner)
      await downgrade.sql`
        update public.trip_members set role = 'viewer' where trip_id = ${trip} and user_id = ${editor}`

      await writer.beginAs(editor)
      const pending = settle(
        writer.sql`
          select public.update_expense(${expense}, ${editor}, 12000, 'Jantar caro', 'alimentacao',
            '2027-01-12', 'by_amount',
            ${pool.json([
              { user_id: owner, amount_cents: 6000 },
              { user_id: editor, amount_cents: 6000 },
            ])}, null)`.execute(),
      )
      await waitUntilBlocked(pool, writer.pid)

      await downgrade.commit()
      const result = await pending
      await writer.rollback()

      expect(result).toMatchObject({ ok: false, code: '42501' })
      const rows = await pool<{ amount_cents: string }[]>`
        select amount_cents::text from public.expenses where id = ${expense}`
      expect(rows[0]?.amount_cents).toBe('10000')
    } finally {
      downgrade.release()
      writer.release()
    }
  })
})

describe('create_expense idempotente com duas conexões', () => {
  it('duas chamadas simultâneas com o mesmo p_expense_id: uma despesa, o mesmo id nas duas', async () => {
    const { owner, editor, trip } = await setup()
    const id = crypto.randomUUID()
    const call = (sql: Sql) =>
      sql<{ id: string }[]>`
        select public.create_expense(${trip}, ${editor}, 10000, 'Jantar', 'alimentacao',
          '2027-01-12', 'by_amount', ${pool.json(splits(owner, editor))}, null, ${id}) as id`

    const first = await session(pool)
    const second = await session(pool)
    try {
      await first.beginAs(editor)
      const firstRows = await call(first.sql)

      await second.beginAs(editor)
      const pending = settle(call(second.sql).execute())
      await waitUntilBlocked(pool, second.pid)

      await first.commit()
      const result = await pending
      await second.commit()

      expect(firstRows[0]?.id).toBe(id)
      expect(result).toMatchObject({ ok: true, value: [{ id }] })
      expect(await expenseCount(trip)).toBe(1)
      const splitRows = await pool<{ n: number }[]>`
        select count(*)::int as n from public.expense_splits where expense_id = ${id}`
      expect(splitRows[0]?.n).toBe(2)
    } finally {
      first.release()
      second.release()
    }
  })

  it('mesmo id com valor diferente na corrida: a segunda é recusada (expense_already_saved)', async () => {
    const { owner, editor, trip } = await setup()
    const id = crypto.randomUUID()
    const first = await session(pool)
    const second = await session(pool)
    try {
      await first.beginAs(editor)
      await first.sql`
        select public.create_expense(${trip}, ${editor}, 10000, 'Jantar', 'alimentacao',
          '2027-01-12', 'by_amount', ${pool.json(splits(owner, editor))}, null, ${id})`

      await second.beginAs(editor)
      const pending = settle(
        second.sql`
          select public.create_expense(${trip}, ${editor}, 20000, 'Jantar', 'alimentacao',
            '2027-01-12', 'by_amount',
            ${pool.json([
              { user_id: owner, amount_cents: 10000 },
              { user_id: editor, amount_cents: 10000 },
            ])}, null, ${id})`.execute(),
      )
      await waitUntilBlocked(pool, second.pid)

      await first.commit()
      const result = await pending
      await second.rollback()

      expect(result).toMatchObject({ ok: false, code: 'P0001', message: 'expense_already_saved' })
      expect(await expenseCount(trip)).toBe(1)
    } finally {
      first.release()
      second.release()
    }
  })
})
