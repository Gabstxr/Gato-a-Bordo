// @vitest-environment node
/**
 * Criação de viagem idempotente (20261205000001): authenticated pode enviar o `id` no INSERT;
 * reenvio com o mesmo id dá 23505 trips_pkey (não duplica), inclusive para quem está no limite
 * de 200 viagens. A RLS de INSERT e o limite para ids novos não mudam; anon segue sem acesso.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asAnon, createTestDb, queryAs, signUp } from './harness.ts'

const PKEY_CONFLICT = { code: '23505', message: expect.stringMatching(/trips_pkey/) }
const RLS_VIOLATION = { code: '42501', message: expect.stringMatching(/row-level security/) }
const PERMISSION_DENIED = { code: '42501', message: expect.stringMatching(/permission denied/) }
const TOO_MANY_TRIPS = { code: 'P0001', message: 'too_many_trips' }

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

function insertWithId(user: string, id: string, title = 'Férias') {
  return queryAs<{ id: string }>(
    db,
    user,
    `insert into public.trips (id, title, destination, start_date, end_date)
     values ($1, $2, 'Lisboa', '2027-07-01', '2027-07-10')
     returning id`,
    [id, title],
  )
}

async function tripsWithId(id: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.trips where id = $1',
    [id],
  )
  return rows[0]?.n ?? -1
}

async function tripsCreatedBy(user: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.trips where created_by = $1',
    [user],
  )
  return rows[0]?.n ?? -1
}

describe('trips: id enviado pelo cliente', () => {
  it('cria com o id do cliente e o criador vira owner', async () => {
    const user = await signUp(db, 'criador')
    const id = crypto.randomUUID()
    expect(await insertWithId(user, id)).toEqual([{ id }])
    const { rows } = await db.query<{ role: string }>(
      'select role from public.trip_members where trip_id = $1 and user_id = $2',
      [id, user],
    )
    expect(rows).toEqual([{ role: 'owner' }])
  })

  it('reenvio com o mesmo id: 23505 trips_pkey, sem segunda viagem', async () => {
    const user = await signUp(db, 'reenvio')
    const id = crypto.randomUUID()
    await insertWithId(user, id)
    await expect(insertWithId(user, id, 'Outro título')).rejects.toMatchObject(PKEY_CONFLICT)
    expect(await tripsWithId(id)).toBe(1)
    expect(await tripsCreatedBy(user)).toBe(1)
  })

  it('id de viagem alheia: 23505, sem ver nem mudar a viagem do outro', async () => {
    const owner = await signUp(db, 'dono')
    const other = await signUp(db, 'outro')
    const id = crypto.randomUUID()
    await insertWithId(owner, id, 'Do dono')
    await expect(insertWithId(other, id, 'Do outro')).rejects.toMatchObject(PKEY_CONFLICT)
    expect(await queryAs(db, other, 'select id from public.trips where id = $1', [id])).toEqual([])
    const { rows } = await db.query<{ title: string; created_by: string }>(
      'select title, created_by from public.trips where id = $1',
      [id],
    )
    expect(rows).toEqual([{ title: 'Do dono', created_by: owner }])
  })

  it('no limite de 200: reenvio da 200ª dá 23505 (não too_many_trips); id novo segue recusado', async () => {
    const user = await signUp(db, 'no-limite')
    await db.query(
      `insert into public.trips (title, destination, start_date, end_date, created_by)
       select 'Viagem ' || g, 'Lisboa', '2027-01-10', '2027-01-20', $1
       from generate_series(1, 199) g`,
      [user],
    )
    const id = crypto.randomUUID()
    await insertWithId(user, id)
    expect(await tripsCreatedBy(user)).toBe(200)

    await expect(insertWithId(user, id)).rejects.toMatchObject(PKEY_CONFLICT)
    await expect(insertWithId(user, crypto.randomUUID())).rejects.toMatchObject(TOO_MANY_TRIPS)
    expect(await tripsCreatedBy(user)).toBe(200)
  })

  it('created_by de outra pessoa continua recusado pela RLS, mesmo com id', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    await expect(
      queryAs(
        db,
        a,
        `insert into public.trips (id, title, destination, start_date, end_date, created_by)
         values ($1, 'X', 'Lisboa', '2027-07-01', '2027-07-10', $2)`,
        [crypto.randomUUID(), b],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('anon continua sem INSERT em trips', async () => {
    await expect(
      asAnon(db, (tx) =>
        tx.query(
          `insert into public.trips (id, title, destination, start_date, end_date)
           values ($1, 'X', 'Lisboa', '2027-07-01', '2027-07-10')`,
          [crypto.randomUUID()],
        ),
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })

  it('id segue sem GRANT de UPDATE', async () => {
    const user = await signUp(db, 'troca-id')
    const id = crypto.randomUUID()
    await insertWithId(user, id)
    await expect(
      queryAs(db, user, 'update public.trips set id = $1 where id = $2', [crypto.randomUUID(), id]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })
})
