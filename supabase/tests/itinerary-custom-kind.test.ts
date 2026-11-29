// @vitest-environment node
/**
 * Tipo personalizado do roteiro (20261207000001): `kind_label` só com `kind = 'other'`, de 1 a
 * 40 caracteres e sem espaços nas pontas; editor grava e troca, leitor continua sem escrever.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addMember, createTestDb, createTrip, mutateAs, queryAs, signUp } from './harness.ts'

// Viagem padrão do harness: 2027-01-10 a 2027-01-20.
const DAY = '2027-01-10'
const CHECK = { code: '23514', constraint: 'itinerary_items_kind_label_valid' }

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

function insert(user: string, trip: string, kind: string, label: string | null) {
  return queryAs<{ id: string; kind: string; kind_label: string | null }>(
    db,
    user,
    `insert into public.itinerary_items (trip_id, day, title, kind, kind_label, created_by)
     values ($1, $2, 'Item', $3, $4, auth.uid()) returning id, kind, kind_label`,
    [trip, DAY, kind, label],
  )
}

describe('itinerary_items.kind_label', () => {
  it('editor cria item com tipo personalizado (kind = other) e pode trocar o nome', async () => {
    const { editor, trip } = await setup()
    const [row] = await insert(editor, trip, 'other', 'Mergulho')
    expect(row).toMatchObject({ kind: 'other', kind_label: 'Mergulho' })
    const changed = await mutateAs(
      db,
      editor,
      'update public.itinerary_items set kind_label = $1 where id = $2',
      ['Show', row?.id],
    )
    expect(changed).toBe(1)
  })

  it('sem nome continua valendo (tipo fixo)', async () => {
    const { owner, trip } = await setup()
    const [row] = await insert(owner, trip, 'meal', null)
    expect(row?.kind_label).toBeNull()
  })

  it('nome com tipo fixo, vazio, com espaços nas pontas ou longo demais é recusado', async () => {
    const { owner, trip } = await setup()
    await expect(insert(owner, trip, 'meal', 'Brunch')).rejects.toMatchObject(CHECK)
    await expect(insert(owner, trip, 'other', '')).rejects.toMatchObject(CHECK)
    await expect(insert(owner, trip, 'other', ' Show')).rejects.toMatchObject(CHECK)
    await expect(insert(owner, trip, 'other', 'x'.repeat(41))).rejects.toMatchObject(CHECK)
    expect(await insert(owner, trip, 'other', 'x'.repeat(40))).toHaveLength(1)
  })

  it('leitor continua sem poder criar', async () => {
    const { viewer, trip } = await setup()
    await expect(insert(viewer, trip, 'other', 'Show')).rejects.toMatchObject({ code: '42501' })
  })
})
