// @vitest-environment node
/**
 * Lugares da viagem (trip_places): RLS por papel, imutabilidade, normalização, duplicata por
 * google_place_id, limite por viagem e ciclo de vida (remoção de membro, conta e viagem).
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addMember,
  createTestDb,
  createTrip,
  mutateAs,
  queryAs,
  queryAsAnon,
  signUp,
} from './harness.ts'

const RLS_VIOLATION = { code: '42501', message: expect.stringMatching(/row-level security/) }
const PERMISSION_DENIED = { code: '42501', message: expect.stringMatching(/permission denied/) }
const err = (code: string, message: string) => ({ code, message })
const ALREADY_SAVED = err('P0001', 'place_already_saved')
const TOO_MANY = err('P0001', 'too_many_places')
const IMMUTABLE = err('42501', 'place_immutable_field')
const check = (constraint: string) => ({ code: '23514', constraint })

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

interface PlaceInput {
  name?: string
  category?: string | null
  address?: string | null
  area?: string | null
  google_place_id?: string | null
  lat?: number | null
  lng?: number | null
  notes?: string | null
  visited_at?: string | null
}

interface PlaceRow {
  id: string
  trip_id: string
  name: string
  category: string
  address: string | null
  area: string | null
  google_place_id: string | null
  lat: number | null
  lng: number | null
  notes: string | null
  visited_at: string | null
  created_by: string | null
}

const PLACE_COLUMNS =
  'id, trip_id, name, category, address, area, google_place_id, lat, lng, notes, visited_at, created_by'

/** Insere como `userId` pelas colunas que o frontend usa; category omitida usa o default. */
async function insertPlace(userId: string, tripId: string, input: PlaceInput = {}) {
  const columns = ['trip_id', 'name']
  const values: unknown[] = [tripId, input.name ?? 'Mirante']
  for (const key of [
    'category',
    'address',
    'area',
    'google_place_id',
    'lat',
    'lng',
    'notes',
    'visited_at',
  ] as const) {
    if (input[key] !== undefined) {
      columns.push(key)
      values.push(input[key])
    }
  }
  const placeholders = values.map((_, i) => `$${i + 1}`).join(', ')
  const rows = await queryAs<PlaceRow>(
    db,
    userId,
    `insert into public.trip_places (${columns.join(', ')}) values (${placeholders})
     returning ${PLACE_COLUMNS}`,
    values,
  )
  const row = rows[0]
  if (!row) throw new Error('insertPlace: nenhuma linha')
  return row
}

const superSelect = async <T>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows

const placeById = (id: string) =>
  superSelect<PlaceRow>(`select ${PLACE_COLUMNS} from public.trip_places where id = $1`, [id])

async function setup() {
  const owner = await signUp(db, 'owner')
  const editor = await signUp(db, 'editor')
  const viewer = await signUp(db, 'viewer')
  const outsider = await signUp(db, 'outsider')
  const trip = await createTrip(db, owner)
  await addMember(db, owner, trip, editor, 'editor')
  await addMember(db, owner, trip, viewer, 'viewer')
  return { owner, editor, viewer, outsider, trip }
}

describe('trip_places: estrutura e privilégios', () => {
  it('RLS habilitada; anon sem privilégio; grants por coluna para authenticated', async () => {
    const [rls] = await superSelect<{ rls: boolean }>(
      "select relrowsecurity as rls from pg_class where oid = 'public.trip_places'::regclass",
    )
    expect(rls?.rls).toBe(true)

    const privileges = await superSelect<Record<string, boolean | string>>(
      `select c as column,
              has_column_privilege('authenticated', 'public.trip_places', c, 'SELECT') as sel,
              has_column_privilege('authenticated', 'public.trip_places', c, 'INSERT') as ins,
              has_column_privilege('authenticated', 'public.trip_places', c, 'UPDATE') as upd,
              has_column_privilege('anon', 'public.trip_places', c, 'SELECT') as anon_sel,
              has_column_privilege('anon', 'public.trip_places', c, 'INSERT') as anon_ins
         from unnest(array['id', 'trip_id', 'name', 'visited_at', 'created_by', 'created_at',
                           'updated_at']) c`,
    )
    const row = (sel: boolean, ins: boolean, upd: boolean) => ({
      sel,
      ins,
      upd,
      anon_sel: false,
      anon_ins: false,
    })
    expect(privileges).toEqual([
      { column: 'id', ...row(true, false, false) },
      { column: 'trip_id', ...row(true, true, false) },
      { column: 'name', ...row(true, true, true) },
      { column: 'visited_at', ...row(true, true, true) },
      { column: 'created_by', ...row(true, true, false) },
      { column: 'created_at', ...row(true, false, false) },
      { column: 'updated_at', ...row(true, false, false) },
    ])

    const [table] = await superSelect<{ del: boolean; anon_del: boolean; trunc: boolean }>(
      `select has_table_privilege('authenticated', 'public.trip_places', 'DELETE') as del,
              has_table_privilege('anon', 'public.trip_places', 'DELETE') as anon_del,
              has_table_privilege('authenticated', 'public.trip_places', 'TRUNCATE') as trunc`,
    )
    expect(table).toEqual({ del: true, anon_del: false, trunc: false })
  })

  it('anon não lê nem grava', async () => {
    const { trip } = await setup()
    await expect(queryAsAnon(db, 'select id from public.trip_places')).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(
      queryAsAnon(db, 'insert into public.trip_places (trip_id, name) values ($1, $2)', [
        trip,
        'X',
      ]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })
})

describe('trip_places: INSERT', () => {
  it('owner e editor inserem; defaults e normalização', async () => {
    const { owner, editor, trip } = await setup()

    const a = await insertPlace(owner, trip, {
      name: '  Miradouro da Graça \n',
      address: '  Calçada da Graça, Lisboa  ',
      area: '   ',
      google_place_id: ' ChIJ-graca ',
      lat: 38.716,
      lng: -9.131,
      notes: '',
    })
    expect(a).toMatchObject({
      trip_id: trip,
      name: 'Miradouro da Graça',
      category: 'other',
      address: 'Calçada da Graça, Lisboa',
      area: null,
      google_place_id: 'ChIJ-graca',
      lat: 38.716,
      lng: -9.131,
      notes: null,
      visited_at: null,
      created_by: owner,
    })

    const b = await insertPlace(editor, trip, { name: 'Time Out Market', category: 'food' })
    expect(b).toMatchObject({ category: 'food', created_by: editor })
  })

  it('viewer e não membro não inserem (RLS)', async () => {
    const { viewer, outsider, trip } = await setup()
    await expect(insertPlace(viewer, trip)).rejects.toMatchObject(RLS_VIOLATION)
    await expect(insertPlace(outsider, trip)).rejects.toMatchObject(RLS_VIOLATION)
    expect(
      await superSelect('select 1 from public.trip_places where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })

  it('created_by precisa ser o próprio usuário', async () => {
    const { owner, editor, trip } = await setup()
    await expect(
      queryAs(
        db,
        editor,
        'insert into public.trip_places (trip_id, name, created_by) values ($1, $2, $3)',
        [trip, 'Outro autor', owner],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
    await expect(
      queryAs(
        db,
        editor,
        'insert into public.trip_places (trip_id, name, created_by) values ($1, $2, null)',
        [trip, 'Sem autor'],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('não aceita id nem created_at pela API', async () => {
    const { owner, trip } = await setup()
    await expect(
      queryAs(db, owner, 'insert into public.trip_places (id, trip_id, name) values ($1, $2, $3)', [
        '00000000-0000-4000-8000-000000000001',
        trip,
        'X',
      ]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })

  it.each<[string, PlaceInput, string]>([
    ['nome vazio', { name: '   ' }, 'trip_places_name_length'],
    ['nome com 121', { name: 'a'.repeat(121) }, 'trip_places_name_length'],
    ['categoria inválida', { category: 'bar' }, 'trip_places_category_valid'],
    ['endereço com 301', { address: 'a'.repeat(301) }, 'trip_places_address_length'],
    ['área com 121', { area: 'a'.repeat(121) }, 'trip_places_area_length'],
    [
      'place id com 301',
      { google_place_id: 'a'.repeat(301) },
      'trip_places_google_place_id_length',
    ],
    ['notas com 2001', { notes: 'a'.repeat(2001) }, 'trip_places_notes_length'],
    ['lat 90.1', { lat: 90.1, lng: 0 }, 'trip_places_lat_range'],
    ['lat -91', { lat: -91, lng: 0 }, 'trip_places_lat_range'],
    ['lat NaN', { lat: Number.NaN, lng: 0 }, 'trip_places_lat_range'],
    ['lng 180.5', { lat: 0, lng: 180.5 }, 'trip_places_lng_range'],
    ['lng -181', { lat: 0, lng: -181 }, 'trip_places_lng_range'],
    ['lng infinito', { lat: 0, lng: Number.POSITIVE_INFINITY }, 'trip_places_lng_range'],
    ['só lat', { lat: 10 }, 'trip_places_coords_pair'],
    ['só lng', { lng: 10 }, 'trip_places_coords_pair'],
  ])('recusa: %s', async (_label, input, constraint) => {
    const { owner, trip } = await setup()
    await expect(insertPlace(owner, trip, input)).rejects.toMatchObject(check(constraint))
  })

  it('aceita os limites exatos', async () => {
    const { owner, trip } = await setup()
    const row = await insertPlace(owner, trip, {
      name: 'a'.repeat(120),
      address: 'b'.repeat(300),
      area: 'c'.repeat(120),
      google_place_id: 'd'.repeat(300),
      notes: 'e'.repeat(2000),
      lat: -90,
      lng: 180,
      category: 'nightlife',
    })
    expect(row.name).toHaveLength(120)
  })

  it('categoria null explícita é recusada (not null)', async () => {
    const { owner, trip } = await setup()
    await expect(insertPlace(owner, trip, { category: null })).rejects.toMatchObject({
      code: '23502',
    })
  })
})

describe('trip_places: SELECT', () => {
  it('membros de qualquer papel leem; não membro recebe 0 linhas', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    const place = await insertPlace(owner, trip)
    const select = 'select id from public.trip_places where trip_id = $1'
    for (const user of [owner, editor, viewer]) {
      expect(await queryAs(db, user, select, [trip])).toEqual([{ id: place.id }])
    }
    expect(await queryAs(db, outsider, select, [trip])).toEqual([])
    expect(await queryAs(db, outsider, 'select id from public.trip_places')).toEqual([])
  })
})

describe('trip_places: UPDATE', () => {
  const update = (userId: string, id: string, set: string, params: unknown[] = []) =>
    mutateAs(db, userId, `update public.trip_places set ${set} where id = $1`, [id, ...params])

  it('owner e editor editam e marcam/desmarcam visitado; updated_at avança', async () => {
    const { owner, editor, trip } = await setup()
    const place = await insertPlace(owner, trip)
    const [before] = await superSelect<{ updated_at: string }>(
      'select updated_at from public.trip_places where id = $1',
      [place.id],
    )

    expect(await update(editor, place.id, 'visited_at = now()')).toBe(1)
    expect((await placeById(place.id))[0]?.visited_at).not.toBeNull()
    expect(await update(owner, place.id, 'visited_at = null')).toBe(1)
    expect((await placeById(place.id))[0]?.visited_at).toBeNull()

    expect(
      await update(
        editor,
        place.id,
        "name = '  Castelo  ', category = 'attraction', area = ' Alfama ', lat = 1, lng = 2",
      ),
    ).toBe(1)
    const [after] = await placeById(place.id)
    expect(after).toMatchObject({
      name: 'Castelo',
      category: 'attraction',
      area: 'Alfama',
      lat: 1,
      lng: 2,
      created_by: owner,
    })
    const [stamp] = await superSelect<{ updated_at: string }>(
      'select updated_at from public.trip_places where id = $1',
      [place.id],
    )
    expect(new Date(stamp?.updated_at ?? 0).getTime()).toBeGreaterThan(
      new Date(before?.updated_at ?? 0).getTime(),
    )
  })

  it('viewer e não membro não editam (0 linhas, nada muda)', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    const place = await insertPlace(owner, trip)
    expect(await update(viewer, place.id, "name = 'Viewer'")).toBe(0)
    expect(await update(viewer, place.id, 'visited_at = now()')).toBe(0)
    expect(await update(outsider, place.id, "name = 'Fora'")).toBe(0)
    expect(await placeById(place.id)).toMatchObject([{ name: 'Mirante', visited_at: null }])
  })

  it('trip_id e created_by: API recebe permission denied; superuser recebe place_immutable_field', async () => {
    const { owner, editor, trip } = await setup()
    const otherTrip = await createTrip(db, owner)
    const place = await insertPlace(owner, trip)

    await expect(update(owner, place.id, 'trip_id = $2', [otherTrip])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(update(owner, place.id, 'created_by = $2', [editor])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(update(owner, place.id, 'id = gen_random_uuid()')).rejects.toMatchObject(
      PERMISSION_DENIED,
    )

    await expect(
      db.query('update public.trip_places set trip_id = $2 where id = $1', [place.id, otherTrip]),
    ).rejects.toMatchObject(IMMUTABLE)
    await expect(
      db.query('update public.trip_places set created_by = $2 where id = $1', [place.id, editor]),
    ).rejects.toMatchObject(IMMUTABLE)
    await expect(
      db.query('update public.trip_places set created_by = null where id = $1', [place.id]),
    ).rejects.toMatchObject(IMMUTABLE)
    expect(await placeById(place.id)).toMatchObject([{ trip_id: trip, created_by: owner }])
  })
})

describe('trip_places: DELETE', () => {
  it('viewer e não membro não apagam; editor e owner apagam', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    const a = await insertPlace(owner, trip, { name: 'A' })
    const b = await insertPlace(editor, trip, { name: 'B' })
    const del = (userId: string, id: string) =>
      mutateAs(db, userId, 'delete from public.trip_places where id = $1', [id])

    expect(await del(viewer, a.id)).toBe(0)
    expect(await del(outsider, a.id)).toBe(0)
    expect(await placeById(a.id)).toHaveLength(1)

    expect(await del(editor, a.id)).toBe(1)
    expect(await del(owner, b.id)).toBe(1)
    expect(
      await superSelect('select 1 from public.trip_places where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })
})

describe('trip_places: google_place_id único por viagem', () => {
  it('repetido na mesma viagem dá place_already_saved (inclusive após aparar)', async () => {
    const { owner, editor, trip } = await setup()
    await insertPlace(owner, trip, { google_place_id: 'ChIJ-1' })
    await expect(
      insertPlace(editor, trip, { name: 'De novo', google_place_id: 'ChIJ-1' }),
    ).rejects.toMatchObject(ALREADY_SAVED)
    await expect(
      insertPlace(editor, trip, { name: 'Com espaço', google_place_id: '  ChIJ-1 ' }),
    ).rejects.toMatchObject(ALREADY_SAVED)
  })

  it('UPDATE para um id já salvo dá place_already_saved; manter o próprio id não', async () => {
    const { owner, trip } = await setup()
    await insertPlace(owner, trip, { google_place_id: 'ChIJ-a' })
    const b = await insertPlace(owner, trip, { name: 'B', google_place_id: 'ChIJ-b' })
    await expect(
      mutateAs(
        db,
        owner,
        "update public.trip_places set google_place_id = 'ChIJ-a' where id = $1",
        [b.id],
      ),
    ).rejects.toMatchObject(ALREADY_SAVED)
    expect(
      await mutateAs(
        db,
        owner,
        "update public.trip_places set google_place_id = 'ChIJ-b', name = 'B2' where id = $1",
        [b.id],
      ),
    ).toBe(1)
  })

  it('mesmo id em outra viagem e vários nulos na mesma viagem são permitidos', async () => {
    const { owner, trip } = await setup()
    const otherTrip = await createTrip(db, owner)
    await insertPlace(owner, trip, { google_place_id: 'ChIJ-x' })
    await insertPlace(owner, otherTrip, { google_place_id: 'ChIJ-x' })
    await insertPlace(owner, trip, { name: 'Sem id 1' })
    await insertPlace(owner, trip, { name: 'Sem id 2', google_place_id: '' })
    expect(
      await superSelect('select 1 from public.trip_places where trip_id = $1', [trip]),
    ).toHaveLength(3)
  })

  it('viewer e não membro recebem erro de RLS, não place_already_saved (sem oráculo)', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    await insertPlace(owner, trip, { google_place_id: 'ChIJ-secreto' })
    for (const user of [viewer, outsider]) {
      await expect(
        insertPlace(user, trip, { google_place_id: 'ChIJ-secreto' }),
      ).rejects.toMatchObject(RLS_VIOLATION)
    }
  })

  it('o índice parcial existe como rede de segurança', async () => {
    const [index] = await superSelect<{ def: string }>(
      "select pg_get_indexdef('public.trip_places_trip_google_place_id_key'::regclass) as def",
    )
    expect(index?.def).toMatch(
      /UNIQUE INDEX .* \(trip_id, google_place_id\) WHERE \(google_place_id IS NOT NULL\)/,
    )
  })
})

describe('trip_places: limite de 500 por viagem', () => {
  it('o 501º lugar dá too_many_places (API e superuser); outra viagem não é afetada', async () => {
    const { owner, editor, viewer, trip } = await setup()
    await db.query(
      `insert into public.trip_places (trip_id, name, created_by)
       select $1, 'Lugar ' || g, $2 from generate_series(1, 499) g`,
      [trip, owner],
    )
    await insertPlace(editor, trip, { name: 'Quingentésimo' })
    await expect(insertPlace(owner, trip, { name: 'Excesso' })).rejects.toMatchObject(TOO_MANY)
    await expect(
      db.query('insert into public.trip_places (trip_id, name, created_by) values ($1, $2, $3)', [
        trip,
        'Excesso',
        owner,
      ]),
    ).rejects.toMatchObject(TOO_MANY)
    // Viewer continua recebendo erro de RLS (o trigger não revela a contagem).
    await expect(insertPlace(viewer, trip)).rejects.toMatchObject(RLS_VIOLATION)

    const otherTrip = await createTrip(db, owner)
    await insertPlace(owner, otherTrip, { name: 'Outra viagem' })

    // Apagar libera espaço; editar não conta como novo.
    const [any] = await superSelect<{ id: string }>(
      'select id from public.trip_places where trip_id = $1 limit 1',
      [trip],
    )
    expect(
      await mutateAs(db, owner, "update public.trip_places set notes = 'ok' where trip_id = $1", [
        trip,
      ]),
    ).toBe(500)
    expect(
      await mutateAs(db, owner, 'delete from public.trip_places where id = $1', [any?.id]),
    ).toBe(1)
    await insertPlace(owner, trip, { name: 'Agora cabe' })
  }, 30_000)
})

describe('trip_places: ciclo de vida', () => {
  it('remover o membro que criou lugares NÃO é bloqueado; o lugar fica com o autor', async () => {
    const { owner, editor, trip } = await setup()
    const place = await insertPlace(editor, trip, { name: 'Do editor' })

    expect(
      await mutateAs(
        db,
        owner,
        'delete from public.trip_members where trip_id = $1 and user_id = $2',
        [trip, editor],
      ),
    ).toBe(1)
    expect(await placeById(place.id)).toMatchObject([{ trip_id: trip, created_by: editor }])
    // Ex-membro perde o acesso.
    expect(
      await queryAs(db, editor, 'select id from public.trip_places where trip_id = $1', [trip]),
    ).toEqual([])
    expect(
      await mutateAs(db, editor, "update public.trip_places set name = 'x' where id = $1", [
        place.id,
      ]),
    ).toBe(0)
    // O owner segue editando o lugar.
    expect(
      await mutateAs(db, owner, 'update public.trip_places set visited_at = now() where id = $1', [
        place.id,
      ]),
    ).toBe(1)
  })

  it('sair da viagem também não é bloqueado pelos lugares criados', async () => {
    const { owner, editor, trip } = await setup()
    const place = await insertPlace(editor, trip)
    expect(
      await mutateAs(
        db,
        editor,
        'delete from public.trip_members where trip_id = $1 and user_id = $2',
        [trip, editor],
      ),
    ).toBe(1)
    expect(await placeById(place.id)).toMatchObject([{ created_by: editor }])
    expect(owner).toBeDefined()
  })

  it('rebaixado a viewer deixa de escrever na hora', async () => {
    const { owner, editor, trip } = await setup()
    const place = await insertPlace(editor, trip)
    expect(
      await mutateAs(
        db,
        owner,
        "update public.trip_members set role = 'viewer' where trip_id = $1 and user_id = $2",
        [trip, editor],
      ),
    ).toBe(1)
    expect(
      await mutateAs(db, editor, "update public.trip_places set name = 'x' where id = $1", [
        place.id,
      ]),
    ).toBe(0)
    await expect(insertPlace(editor, trip)).rejects.toMatchObject(RLS_VIOLATION)
    expect(
      await queryAs(db, editor, 'select id from public.trip_places where id = $1', [place.id]),
    ).toHaveLength(1)
  })

  it('apagar a conta do autor zera created_by (ON DELETE SET NULL) e mantém o lugar', async () => {
    const { owner, editor, trip } = await setup()
    const place = await insertPlace(editor, trip)
    await db.query('delete from auth.users where id = $1', [editor])
    expect(await placeById(place.id)).toMatchObject([{ trip_id: trip, created_by: null }])
    expect(
      await queryAs(db, owner, 'select id from public.trip_places where id = $1', [place.id]),
    ).toHaveLength(1)
  })

  it('apagar a viagem apaga os lugares em cascata', async () => {
    const { owner, trip } = await setup()
    await insertPlace(owner, trip, { google_place_id: 'ChIJ-cascade' })
    expect(await mutateAs(db, owner, 'delete from public.trips where id = $1', [trip])).toBe(1)
    expect(
      await superSelect('select 1 from public.trip_places where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })
})
