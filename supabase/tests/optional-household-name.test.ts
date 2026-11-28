// @vitest-environment node
/**
 * Nome do núcleo opcional (20261204000001): NULL é aceito (vários por viagem); com valor, a
 * regra de 1 a 60 caracteres e a unicidade por viagem continuam.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addMember, createTestDb, createTrip, mutateAs, queryAs, signUp } from './harness.ts'

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

async function setup() {
  const owner = await signUp(db, 'owner')
  const editor = await signUp(db, 'editor')
  const viewer = await signUp(db, 'viewer')
  const trip = await createTrip(db, owner)
  await addMember(db, owner, trip, editor, 'editor')
  await addMember(db, owner, trip, viewer, 'viewer')
  return { owner, editor, viewer, trip }
}

function insert(user: string, trip: string, name: string | null, kind = 'couple') {
  return queryAs<{ id: string; name: string | null }>(
    db,
    user,
    'insert into public.trip_households (trip_id, name, kind) values ($1, $2, $3) returning id, name',
    [trip, name, kind],
  )
}

const CHECK_VIOLATION = { code: '23514' }
const UNIQUE_VIOLATION = { code: '23505' }

describe('trip_households.name opcional', () => {
  it('owner e editor criam grupos sem nome, vários na mesma viagem', async () => {
    const { owner, editor, trip } = await setup()
    const [first] = await insert(owner, trip, null)
    const [second] = await insert(editor, trip, null, 'family')
    expect(first?.name).toBeNull()
    expect(second?.name).toBeNull()
    expect(first?.id).not.toBe(second?.id)
  })

  it('leitor continua sem poder criar, mesmo sem nome', async () => {
    const { viewer, trip } = await setup()
    await expect(insert(viewer, trip, null)).rejects.toMatchObject({ code: '42501' })
  })

  it('nome pode ser tirado e posto de volta', async () => {
    const { owner, trip } = await setup()
    const [row] = await insert(owner, trip, 'Casal Silva')
    const id = row?.id
    const setName = (name: string | null) =>
      mutateAs(db, owner, 'update public.trip_households set name = $1 where id = $2', [name, id])
    expect(await setName(null)).toBe(1)
    expect(await setName('Ana e Beto')).toBe(1)
  })

  it('com valor, continua de 1 a 60 caracteres e sem ser só espaços', async () => {
    const { owner, trip } = await setup()
    await expect(insert(owner, trip, '')).rejects.toMatchObject(CHECK_VIOLATION)
    await expect(insert(owner, trip, '   ')).rejects.toMatchObject(CHECK_VIOLATION)
    await expect(insert(owner, trip, 'x'.repeat(61))).rejects.toMatchObject(CHECK_VIOLATION)
    expect(await insert(owner, trip, 'x'.repeat(60))).toHaveLength(1)
  })

  it('nomes preenchidos continuam únicos por viagem (sem diferenciar maiúsculas)', async () => {
    const { owner, trip } = await setup()
    await insert(owner, trip, 'Família Souza', 'family')
    await expect(insert(owner, trip, ' família souza ', 'family')).rejects.toMatchObject(
      UNIQUE_VIOLATION,
    )
  })
})
