// @vitest-environment node
/**
 * Roteiro (itinerary_items + reorder_itinerary_day): RLS por papel, imutabilidade,
 * normalização, dia dentro da viagem, posição automática, limite por viagem, FK composta com
 * trip_places (ON DELETE SET NULL (place_id)) e ciclo de vida.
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
const OUT_OF_TRIP = err('P0001', 'itinerary_day_out_of_trip')
const TOO_MANY = err('P0001', 'too_many_itinerary_items')
const MISMATCH = err('P0001', 'itinerary_reorder_mismatch')
const NOT_ALLOWED = err('42501', 'not_allowed')
const NOT_AUTHENTICATED = err('42501', 'not_authenticated')
const IMMUTABLE = err('42501', 'itinerary_immutable_field')
const check = (constraint: string) => ({ code: '23514', constraint })

// Viagem padrão do harness: 2027-01-10 a 2027-01-20.
const DAY1 = '2027-01-10'
const DAY2 = '2027-01-11'
const LAST = '2027-01-20'

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

interface ItemInput {
  day?: string
  title?: string
  starts_at_time?: string | null
  ends_at_time?: string | null
  kind?: string | null
  place_id?: string | null
  location_text?: string | null
  booking_ref?: string | null
  notes?: string | null
  position?: number | null
}

interface ItemRow {
  id: string
  trip_id: string
  day: string
  starts_at_time: string | null
  ends_at_time: string | null
  title: string
  kind: string
  place_id: string | null
  location_text: string | null
  booking_ref: string | null
  notes: string | null
  position: number
  created_by: string | null
}

const ITEM_COLUMNS = `id, trip_id, to_char(day, 'YYYY-MM-DD') as day, starts_at_time::text,
  ends_at_time::text, title, kind, place_id, location_text, booking_ref, notes, position,
  created_by`

/** Insere como `userId` pelas colunas que o frontend usa; omitidos usam o default. */
async function insertItem(userId: string, tripId: string, input: ItemInput = {}) {
  const columns = ['trip_id', 'day', 'title']
  const values: unknown[] = [tripId, input.day ?? DAY1, input.title ?? 'Passeio']
  for (const key of [
    'starts_at_time',
    'ends_at_time',
    'kind',
    'place_id',
    'location_text',
    'booking_ref',
    'notes',
    'position',
  ] as const) {
    if (input[key] !== undefined) {
      columns.push(key)
      values.push(input[key])
    }
  }
  const placeholders = values.map((_, i) => `$${i + 1}`).join(', ')
  const rows = await queryAs<ItemRow>(
    db,
    userId,
    `insert into public.itinerary_items (${columns.join(', ')}) values (${placeholders})
     returning ${ITEM_COLUMNS}`,
    values,
  )
  const row = rows[0]
  if (!row) throw new Error('insertItem: nenhuma linha')
  return row
}

const superSelect = async <T>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows

const itemById = (id: string) =>
  superSelect<ItemRow>(`select ${ITEM_COLUMNS} from public.itinerary_items where id = $1`, [id])

/** Ids do dia na ordem (position, created_at, id), como a UI ordena. */
const dayOrder = async (tripId: string, day: string) =>
  (
    await superSelect<{ id: string; position: number }>(
      `select id, position from public.itinerary_items
        where trip_id = $1 and day = $2 order by position, created_at, id`,
      [tripId, day],
    )
  ).map((r) => [r.id, r.position] as const)

const update = (userId: string, id: string, set: string, params: unknown[] = []) =>
  mutateAs(db, userId, `update public.itinerary_items set ${set} where id = $1`, [id, ...params])

const reorder = (userId: string, tripId: string, day: string, ids: unknown) =>
  queryAs(db, userId, 'select public.reorder_itinerary_day($1, $2, $3)', [tripId, day, ids])

async function insertPlace(userId: string, tripId: string, name = 'Mirante') {
  const rows = await queryAs<{ id: string }>(
    db,
    userId,
    'insert into public.trip_places (trip_id, name) values ($1, $2) returning id',
    [tripId, name],
  )
  const row = rows[0]
  if (!row) throw new Error('insertPlace: nenhuma linha')
  return row.id
}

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

describe('itinerary_items: estrutura e privilégios', () => {
  it('RLS habilitada; anon sem privilégio; grants por coluna para authenticated', async () => {
    const [rls] = await superSelect<{ rls: boolean }>(
      "select relrowsecurity as rls from pg_class where oid = 'public.itinerary_items'::regclass",
    )
    expect(rls?.rls).toBe(true)

    const privileges = await superSelect<Record<string, boolean | string>>(
      `select c as column,
              has_column_privilege('authenticated', 'public.itinerary_items', c, 'SELECT') as sel,
              has_column_privilege('authenticated', 'public.itinerary_items', c, 'INSERT') as ins,
              has_column_privilege('authenticated', 'public.itinerary_items', c, 'UPDATE') as upd,
              has_column_privilege('anon', 'public.itinerary_items', c, 'SELECT') as anon_sel,
              has_column_privilege('anon', 'public.itinerary_items', c, 'INSERT') as anon_ins,
              has_column_privilege('anon', 'public.itinerary_items', c, 'UPDATE') as anon_upd
         from unnest(array['id', 'trip_id', 'day', 'starts_at_time', 'ends_at_time', 'title',
                           'kind', 'place_id', 'location_text', 'booking_ref', 'notes',
                           'position', 'created_by', 'created_at', 'updated_at']) c`,
    )
    const row = (sel: boolean, ins: boolean, upd: boolean) => ({
      sel,
      ins,
      upd,
      anon_sel: false,
      anon_ins: false,
      anon_upd: false,
    })
    const writable = (column: string) => ({ column, ...row(true, true, true) })
    expect(privileges).toEqual([
      { column: 'id', ...row(true, false, false) },
      { column: 'trip_id', ...row(true, true, false) },
      writable('day'),
      writable('starts_at_time'),
      writable('ends_at_time'),
      writable('title'),
      writable('kind'),
      writable('place_id'),
      writable('location_text'),
      writable('booking_ref'),
      writable('notes'),
      writable('position'),
      { column: 'created_by', ...row(true, true, false) },
      { column: 'created_at', ...row(true, false, false) },
      { column: 'updated_at', ...row(true, false, false) },
    ])

    const [table] = await superSelect<Record<string, boolean>>(
      `select has_table_privilege('authenticated', 'public.itinerary_items', 'DELETE') as del,
              has_table_privilege('anon', 'public.itinerary_items', 'DELETE') as anon_del,
              has_table_privilege('authenticated', 'public.itinerary_items', 'TRUNCATE') as trunc,
              has_function_privilege('anon',
                'public.reorder_itinerary_day(uuid, date, uuid[])', 'EXECUTE') as anon_rpc,
              has_function_privilege('authenticated',
                'public.reorder_itinerary_day(uuid, date, uuid[])', 'EXECUTE') as auth_rpc,
              has_function_privilege('authenticated',
                'public.itinerary_items_before_write()', 'EXECUTE') as auth_trigger_fn`,
    )
    expect(table).toEqual({
      del: true,
      anon_del: false,
      trunc: false,
      anon_rpc: false,
      auth_rpc: true,
      auth_trigger_fn: false,
    })
  })

  it('funções SECURITY DEFINER com search_path vazio', async () => {
    const rows = await superSelect<{ name: string; secdef: boolean; config: string[] | null }>(
      `select proname as name, prosecdef as secdef, proconfig as config
         from pg_proc
        where proname in ('itinerary_items_before_write', 'reorder_itinerary_day')
        order by proname`,
    )
    expect(rows).toEqual([
      { name: 'itinerary_items_before_write', secdef: true, config: ['search_path=""'] },
      { name: 'reorder_itinerary_day', secdef: true, config: ['search_path=""'] },
    ])
  })

  it('anon não lê, não grava e não chama a RPC', async () => {
    const { owner, trip } = await setup()
    const item = await insertItem(owner, trip)
    await expect(queryAsAnon(db, 'select id from public.itinerary_items')).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(
      queryAsAnon(
        db,
        'insert into public.itinerary_items (trip_id, day, title) values ($1, $2, $3)',
        [trip, DAY1, 'X'],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    await expect(
      queryAsAnon(db, "update public.itinerary_items set title = 'x' where id = $1", [item.id]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    await expect(
      queryAsAnon(db, 'delete from public.itinerary_items where id = $1', [item.id]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    await expect(
      queryAsAnon(db, 'select public.reorder_itinerary_day($1, $2, $3)', [trip, DAY1, [item.id]]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })
})

describe('itinerary_items: INSERT', () => {
  it('owner e editor inserem; defaults e normalização', async () => {
    const { owner, editor, trip } = await setup()
    const a = await insertItem(owner, trip, {
      title: '  Voo para Lisboa \n',
      kind: 'transport',
      starts_at_time: '22:30',
      ends_at_time: '06:15',
      location_text: '  GRU, Terminal 3 ',
      booking_ref: ' ABC123\t',
      notes: '   ',
    })
    expect(a).toMatchObject({
      trip_id: trip,
      day: DAY1,
      title: 'Voo para Lisboa',
      kind: 'transport',
      starts_at_time: '22:30:00',
      ends_at_time: '06:15:00',
      place_id: null,
      location_text: 'GRU, Terminal 3',
      booking_ref: 'ABC123',
      notes: null,
      position: 1,
      created_by: owner,
    })

    const b = await insertItem(editor, trip, { title: 'Almoço', booking_ref: '' })
    expect(b).toMatchObject({ kind: 'activity', booking_ref: null, created_by: editor })
  })

  it('viewer e não membro não inserem (RLS), mesmo com dia fora da viagem', async () => {
    const { viewer, outsider, trip } = await setup()
    for (const user of [viewer, outsider]) {
      await expect(insertItem(user, trip)).rejects.toMatchObject(RLS_VIOLATION)
      // Sem oráculo: não recebem itinerary_day_out_of_trip (não descobrem as datas).
      await expect(insertItem(user, trip, { day: '2030-01-01' })).rejects.toMatchObject(
        RLS_VIOLATION,
      )
    }
    expect(
      await superSelect('select 1 from public.itinerary_items where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })

  it('não membro em viagem inexistente também recebe erro de RLS', async () => {
    const { outsider } = await setup()
    await expect(
      insertItem(outsider, '00000000-0000-4000-8000-000000000099'),
    ).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('created_by precisa ser o próprio usuário', async () => {
    const { owner, editor, trip } = await setup()
    await expect(
      queryAs(
        db,
        editor,
        'insert into public.itinerary_items (trip_id, day, title, created_by) values ($1, $2, $3, $4)',
        [trip, DAY1, 'Outro autor', owner],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
    await expect(
      queryAs(
        db,
        editor,
        'insert into public.itinerary_items (trip_id, day, title, created_by) values ($1, $2, $3, null)',
        [trip, DAY1, 'Sem autor'],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('não aceita id nem created_at pela API', async () => {
    const { owner, trip } = await setup()
    await expect(
      queryAs(
        db,
        owner,
        'insert into public.itinerary_items (id, trip_id, day, title) values ($1, $2, $3, $4)',
        ['00000000-0000-4000-8000-000000000001', trip, DAY1, 'X'],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })

  it.each<[string, ItemInput, string]>([
    ['título vazio', { title: ' \t ' }, 'itinerary_items_title_length'],
    ['título com 121', { title: 'a'.repeat(121) }, 'itinerary_items_title_length'],
    ['tipo inválido', { kind: 'flight' }, 'itinerary_items_kind_valid'],
    ['fim sem início', { ends_at_time: '10:00' }, 'itinerary_items_ends_requires_starts'],
    ['início 24:00', { starts_at_time: '24:00' }, 'itinerary_items_time_range'],
    ['fim 24:00', { starts_at_time: '10:00', ends_at_time: '24:00' }, 'itinerary_items_time_range'],
    ['local com 301', { location_text: 'a'.repeat(301) }, 'itinerary_items_location_text_length'],
    ['reserva com 121', { booking_ref: 'a'.repeat(121) }, 'itinerary_items_booking_ref_length'],
    ['notas com 2001', { notes: 'a'.repeat(2001) }, 'itinerary_items_notes_length'],
    ['posição -1', { position: -1 }, 'itinerary_items_position_range'],
    ['posição 1000001', { position: 1_000_001 }, 'itinerary_items_position_range'],
  ])('recusa: %s', async (_label, input, constraint) => {
    const { owner, trip } = await setup()
    await expect(insertItem(owner, trip, input)).rejects.toMatchObject(check(constraint))
  })

  it('aceita os limites exatos e horários iguais ou virando o dia', async () => {
    const { owner, trip } = await setup()
    const row = await insertItem(owner, trip, {
      title: 'a'.repeat(120),
      location_text: 'b'.repeat(300),
      booking_ref: 'c'.repeat(120),
      notes: 'd'.repeat(2000),
      kind: 'lodging',
      starts_at_time: '23:59:59',
      ends_at_time: '00:00',
      position: 1_000_000,
    })
    expect(row).toMatchObject({ kind: 'lodging', position: 1_000_000 })
    expect(row.title).toHaveLength(120)
    for (const kind of ['activity', 'meal', 'transport', 'other']) {
      await insertItem(owner, trip, { kind, starts_at_time: '09:00', ends_at_time: '09:00' })
    }
    // No teto, a position automática empata com o último em vez de violar o check.
    const onlyStart = await insertItem(owner, trip, { starts_at_time: '08:00' })
    expect(onlyStart).toMatchObject({
      starts_at_time: '08:00:00',
      ends_at_time: null,
      position: 1_000_000,
    })
  })

  it('kind null explícito é recusado (not null)', async () => {
    const { owner, trip } = await setup()
    await expect(insertItem(owner, trip, { kind: null })).rejects.toMatchObject({ code: '23502' })
  })
})

describe('itinerary_items: dia dentro da viagem', () => {
  it('INSERT aceita o primeiro e o último dia e recusa fora do intervalo', async () => {
    const { owner, editor, trip } = await setup()
    await insertItem(owner, trip, { day: DAY1 })
    await insertItem(editor, trip, { day: LAST })
    await expect(insertItem(owner, trip, { day: '2027-01-09' })).rejects.toMatchObject(OUT_OF_TRIP)
    await expect(insertItem(editor, trip, { day: '2027-01-21' })).rejects.toMatchObject(OUT_OF_TRIP)
    // Sem sessão (servidor) também confere.
    await expect(
      db.query(
        "insert into public.itinerary_items (trip_id, day, title) values ($1, '2027-02-01', 'X')",
        [trip],
      ),
    ).rejects.toMatchObject(OUT_OF_TRIP)
  })

  it('UPDATE que troca o dia confere; UPDATE sem trocar o dia não confere', async () => {
    const { owner, editor, trip } = await setup()
    const item = await insertItem(owner, trip, { day: DAY1 })
    await expect(update(editor, item.id, "day = '2027-01-25'")).rejects.toMatchObject(OUT_OF_TRIP)
    expect(await update(editor, item.id, `day = '${LAST}'`)).toBe(1)

    // A viagem encolhe: o item antigo continua existindo, fora do intervalo.
    expect(
      await mutateAs(
        db,
        owner,
        "update public.trips set start_date = '2027-01-12', end_date = '2027-01-15' where id = $1",
        [trip],
      ),
    ).toBe(1)
    expect(await itemById(item.id)).toMatchObject([{ day: LAST }])
    // Pode ser editado sem trocar o dia, reordenado e apagado.
    expect(await update(editor, item.id, "title = 'Ainda aqui', notes = 'x'")).toBe(1)
    await reorder(owner, trip, LAST, [item.id])
    // Mas não pode ir para outro dia fora do intervalo nem receber item novo fora dele.
    await expect(update(owner, item.id, `day = '${DAY1}'`)).rejects.toMatchObject(OUT_OF_TRIP)
    await expect(insertItem(owner, trip, { day: LAST })).rejects.toMatchObject(OUT_OF_TRIP)
    expect(await update(owner, item.id, "day = '2027-01-13'")).toBe(1)
    expect(
      await mutateAs(db, owner, 'delete from public.itinerary_items where id = $1', [item.id]),
    ).toBe(1)
  })
})

describe('itinerary_items: posição', () => {
  it('INSERT sem position (ou null) vai para o fim do dia; com position, respeita', async () => {
    const { owner, editor, trip } = await setup()
    const a = await insertItem(owner, trip, { day: DAY1 })
    const b = await insertItem(editor, trip, { day: DAY1, position: null })
    const c = await insertItem(owner, trip, { day: DAY1, position: 10 })
    const d = await insertItem(owner, trip, { day: DAY1 })
    const e = await insertItem(owner, trip, { day: DAY1, position: 0 })
    const other = await insertItem(owner, trip, { day: DAY2 })
    expect([a.position, b.position, c.position, d.position, e.position]).toEqual([1, 2, 10, 11, 12])
    expect(other.position).toBe(1)

    // UPDATE com position = 0 também vai para o fim do dia.
    expect(await update(owner, a.id, 'position = 0')).toBe(1)
    expect(await itemById(a.id)).toMatchObject([{ position: 13 }])
    // 0 nunca fica gravado.
    expect(
      await superSelect('select 1 from public.itinerary_items where position < 1'),
    ).toHaveLength(0)

    // Outra viagem não interfere.
    const otherTrip = await createTrip(db, owner)
    expect((await insertItem(owner, otherTrip, { day: DAY1 })).position).toBe(1)
  })

  it('trocar de dia sem informar position vai para o fim do novo dia', async () => {
    const { owner, editor, trip } = await setup()
    const a = await insertItem(owner, trip, { day: DAY1 })
    await insertItem(owner, trip, { day: DAY2 })
    await insertItem(owner, trip, { day: DAY2 })
    expect(await update(editor, a.id, `day = '${DAY2}'`)).toBe(1)
    expect(await itemById(a.id)).toMatchObject([{ day: DAY2, position: 3 }])

    // Informando outra position, ela vale.
    const b = await insertItem(owner, trip, { day: DAY1, position: 5 })
    expect(await update(editor, b.id, `day = '${DAY2}', position = 1`)).toBe(1)
    expect(await itemById(b.id)).toMatchObject([{ day: DAY2, position: 1 }])

    // Limitação documentada: a mesma position antiga junto com o novo dia conta como "não
    // informada" (o trigger não distingue) e o item vai para o fim do novo dia.
    const same = await insertItem(owner, trip, { day: DAY1, position: 2 })
    expect(await update(editor, same.id, `day = '${LAST}', position = 2`)).toBe(1)
    expect(await itemById(same.id)).toMatchObject([{ day: LAST, position: 1 }])

    // position = null: fim do dia (mesmo dia ou outro).
    const c = await insertItem(owner, trip, { day: DAY1 })
    expect(await update(owner, c.id, 'position = null')).toBe(1)
    expect(await itemById(c.id)).toMatchObject([{ day: DAY1, position: 1 }])
    expect(await update(owner, c.id, `day = '${DAY2}', position = null`)).toBe(1)
    expect(await itemById(c.id)).toMatchObject([{ day: DAY2, position: 4 }])

    // Editar sem trocar dia nem position mantém a position.
    expect(await update(owner, c.id, "title = 'Outro'")).toBe(1)
    expect(await itemById(c.id)).toMatchObject([{ position: 4 }])
  })
})

describe('itinerary_items: SELECT', () => {
  it('membros de qualquer papel leem; não membro recebe 0 linhas', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    const item = await insertItem(owner, trip)
    const select = 'select id from public.itinerary_items where trip_id = $1'
    for (const user of [owner, editor, viewer]) {
      expect(await queryAs(db, user, select, [trip])).toEqual([{ id: item.id }])
    }
    expect(await queryAs(db, outsider, select, [trip])).toEqual([])
    expect(await queryAs(db, outsider, 'select id from public.itinerary_items')).toEqual([])
  })
})

describe('itinerary_items: UPDATE', () => {
  it('owner e editor editam; updated_at avança', async () => {
    const { owner, editor, trip } = await setup()
    const item = await insertItem(owner, trip)
    const [before] = await superSelect<{ updated_at: string }>(
      'select updated_at from public.itinerary_items where id = $1',
      [item.id],
    )
    expect(
      await update(
        editor,
        item.id,
        "title = '  Museu  ', kind = 'other', starts_at_time = '14:00', ends_at_time = '16:00', location_text = ' '",
      ),
    ).toBe(1)
    expect(await itemById(item.id)).toMatchObject([
      {
        title: 'Museu',
        kind: 'other',
        starts_at_time: '14:00:00',
        ends_at_time: '16:00:00',
        location_text: null,
        created_by: owner,
      },
    ])
    expect(await update(owner, item.id, 'starts_at_time = null, ends_at_time = null')).toBe(1)
    await expect(update(owner, item.id, "ends_at_time = '10:00'")).rejects.toMatchObject(
      check('itinerary_items_ends_requires_starts'),
    )
    const [after] = await superSelect<{ updated_at: string }>(
      'select updated_at from public.itinerary_items where id = $1',
      [item.id],
    )
    expect(new Date(after?.updated_at ?? 0).getTime()).toBeGreaterThan(
      new Date(before?.updated_at ?? 0).getTime(),
    )
  })

  it('viewer e não membro não editam (0 linhas, nada muda)', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    const item = await insertItem(owner, trip)
    expect(await update(viewer, item.id, "title = 'Viewer'")).toBe(0)
    expect(await update(viewer, item.id, `day = '${DAY2}'`)).toBe(0)
    expect(await update(outsider, item.id, "title = 'Fora'")).toBe(0)
    expect(await update(outsider, item.id, "day = '2030-01-01'")).toBe(0)
    expect(await itemById(item.id)).toMatchObject([{ title: 'Passeio', day: DAY1, position: 1 }])
  })

  it('trip_id e created_by: API recebe permission denied; superuser recebe itinerary_immutable_field', async () => {
    const { owner, editor, trip } = await setup()
    const otherTrip = await createTrip(db, owner)
    const item = await insertItem(owner, trip)

    await expect(update(owner, item.id, 'trip_id = $2', [otherTrip])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(update(owner, item.id, 'created_by = $2', [editor])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(update(owner, item.id, 'id = gen_random_uuid()')).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(update(owner, item.id, 'created_at = now()')).rejects.toMatchObject(
      PERMISSION_DENIED,
    )

    await expect(
      db.query('update public.itinerary_items set trip_id = $2 where id = $1', [
        item.id,
        otherTrip,
      ]),
    ).rejects.toMatchObject(IMMUTABLE)
    await expect(
      db.query('update public.itinerary_items set created_by = $2 where id = $1', [
        item.id,
        editor,
      ]),
    ).rejects.toMatchObject(IMMUTABLE)
    await expect(
      db.query('update public.itinerary_items set created_by = null where id = $1', [item.id]),
    ).rejects.toMatchObject(IMMUTABLE)
    expect(await itemById(item.id)).toMatchObject([{ trip_id: trip, created_by: owner }])
  })
})

describe('itinerary_items: DELETE', () => {
  it('viewer e não membro não apagam; editor e owner apagam', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    const a = await insertItem(owner, trip, { title: 'A' })
    const b = await insertItem(editor, trip, { title: 'B' })
    const del = (userId: string, id: string) =>
      mutateAs(db, userId, 'delete from public.itinerary_items where id = $1', [id])

    expect(await del(viewer, a.id)).toBe(0)
    expect(await del(outsider, a.id)).toBe(0)
    expect(await itemById(a.id)).toHaveLength(1)

    expect(await del(editor, a.id)).toBe(1)
    expect(await del(owner, b.id)).toBe(1)
    expect(
      await superSelect('select 1 from public.itinerary_items where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })
})

describe('itinerary_items: lugar (FK composta)', () => {
  it('aceita lugar da mesma viagem; recusa lugar de outra viagem ou inexistente', async () => {
    const { owner, editor, trip } = await setup()
    const place = await insertPlace(owner, trip)
    const otherTrip = await createTrip(db, owner)
    const foreignPlace = await insertPlace(owner, otherTrip, 'De outra viagem')

    const item = await insertItem(editor, trip, { place_id: place })
    expect(item.place_id).toBe(place)

    const fk = { code: '23503', constraint: 'itinerary_items_place_fkey' }
    await expect(insertItem(editor, trip, { place_id: foreignPlace })).rejects.toMatchObject(fk)
    await expect(
      insertItem(editor, trip, { place_id: '00000000-0000-4000-8000-000000000042' }),
    ).rejects.toMatchObject(fk)
    await expect(update(editor, item.id, 'place_id = $2', [foreignPlace])).rejects.toMatchObject(fk)
    expect(await update(editor, item.id, 'place_id = null')).toBe(1)
  })

  it('apagar o lugar zera só o place_id; o item continua na viagem', async () => {
    const { owner, editor, trip } = await setup()
    const place = await insertPlace(owner, trip)
    const item = await insertItem(editor, trip, {
      place_id: place,
      day: DAY2,
      position: 7,
      notes: 'Levar casaco',
    })
    expect(
      await mutateAs(db, editor, 'delete from public.trip_places where id = $1', [place]),
    ).toBe(1)
    expect(await itemById(item.id)).toEqual([
      { ...item, place_id: null, trip_id: trip, day: DAY2, position: 7, notes: 'Levar casaco' },
    ])
    const [fk] = await superSelect<{ def: string }>(
      `select pg_get_constraintdef(oid) as def from pg_constraint
        where conname = 'itinerary_items_place_fkey'`,
    )
    expect(fk?.def).toMatch(/ON DELETE SET NULL \(place_id\)/)
  })
})

describe('itinerary_items: limite de 1000 por viagem', () => {
  it('o 1001º item dá too_many_itinerary_items; viewer segue recebendo RLS', async () => {
    const { owner, editor, viewer, trip } = await setup()
    await db.query(
      `insert into public.itinerary_items (trip_id, day, title, position, created_by)
       select $1, $2::date + (g % 11), 'Item ' || g, g, $3 from generate_series(1, 999) g`,
      [trip, DAY1, owner],
    )
    await insertItem(editor, trip, { title: 'Milésimo' })
    await expect(insertItem(owner, trip, { title: 'Excesso' })).rejects.toMatchObject(TOO_MANY)
    await expect(
      db.query(
        'insert into public.itinerary_items (trip_id, day, title, created_by) values ($1, $2, $3, $4)',
        [trip, DAY1, 'Excesso', owner],
      ),
    ).rejects.toMatchObject(TOO_MANY)
    await expect(insertItem(viewer, trip)).rejects.toMatchObject(RLS_VIOLATION)

    const otherTrip = await createTrip(db, owner)
    await insertItem(owner, otherTrip, { title: 'Outra viagem' })

    // Editar não conta como novo; apagar libera espaço.
    const [any] = await superSelect<{ id: string }>(
      'select id from public.itinerary_items where trip_id = $1 limit 1',
      [trip],
    )
    expect(await update(owner, any?.id ?? '', `day = '${DAY2}'`)).toBe(1)
    expect(
      await mutateAs(db, owner, 'delete from public.itinerary_items where id = $1', [any?.id]),
    ).toBe(1)
    await insertItem(owner, trip, { title: 'Agora cabe' })
  }, 30_000)
})

describe('reorder_itinerary_day', () => {
  it('owner e editor regravam 1..n na ordem informada; outro dia não muda', async () => {
    const { owner, editor, trip } = await setup()
    const a = await insertItem(owner, trip, { day: DAY1 })
    const b = await insertItem(owner, trip, { day: DAY1, position: 5 })
    const c = await insertItem(owner, trip, { day: DAY1, position: 9 })
    const other = await insertItem(owner, trip, { day: DAY2, position: 3 })

    await reorder(editor, trip, DAY1, [c.id, a.id, b.id])
    expect(await dayOrder(trip, DAY1)).toEqual([
      [c.id, 1],
      [a.id, 2],
      [b.id, 3],
    ])
    await reorder(owner, trip, DAY1, [b.id, c.id, a.id])
    expect(await dayOrder(trip, DAY1)).toEqual([
      [b.id, 1],
      [c.id, 2],
      [a.id, 3],
    ])
    expect(await itemById(other.id)).toMatchObject([{ position: 3 }])

    // Dia vazio com lista vazia: nada a fazer, sem erro.
    await reorder(owner, trip, '2027-01-15', [])
  })

  it('lista que falta, sobra, repete, tem null ou é de outro dia dá itinerary_reorder_mismatch', async () => {
    const { owner, trip } = await setup()
    const a = await insertItem(owner, trip, { day: DAY1 })
    const b = await insertItem(owner, trip, { day: DAY1 })
    const other = await insertItem(owner, trip, { day: DAY2 })
    const otherTrip = await createTrip(db, owner)
    const foreign = await insertItem(owner, otherTrip, { day: DAY1 })

    const bad: unknown[] = [
      [a.id],
      [a.id, b.id, other.id],
      [a.id, b.id, b.id],
      [a.id, a.id],
      [a.id, b.id, null],
      [a.id, b.id, foreign.id],
      [a.id, '00000000-0000-4000-8000-000000000077'],
      [],
      null,
    ]
    for (const ids of bad) {
      await expect(reorder(owner, trip, DAY1, ids)).rejects.toMatchObject(MISMATCH)
    }
    expect(await dayOrder(trip, DAY1)).toEqual([
      [a.id, 1],
      [b.id, 2],
    ])
  })

  it('lista desatualizada (alguém moveu um item de dia) é recusada', async () => {
    const { owner, editor, trip } = await setup()
    const a = await insertItem(owner, trip, { day: DAY1 })
    const b = await insertItem(owner, trip, { day: DAY1 })
    expect(await update(editor, b.id, `day = '${DAY2}'`)).toBe(1)
    await expect(reorder(owner, trip, DAY1, [b.id, a.id])).rejects.toMatchObject(MISMATCH)
  })

  it('item que entrou no dia: lista antiga é recusada; a nova, com ele, é aceita', async () => {
    const { owner, editor, trip } = await setup()
    const a = await insertItem(owner, trip, { day: DAY1 })
    const b = await insertItem(owner, trip, { day: DAY2 })
    expect(await update(editor, b.id, `day = '${DAY1}'`)).toBe(1)
    await expect(reorder(owner, trip, DAY1, [a.id])).rejects.toMatchObject(MISMATCH)
    await reorder(owner, trip, DAY1, [b.id, a.id])
    expect(await dayOrder(trip, DAY1)).toEqual([
      [b.id, 1],
      [a.id, 2],
    ])
  })

  it('ordem de travas: itens do dia (por id) antes da viagem, depois da checagem sem lock', async () => {
    // O PGlite tem uma conexão só; a ordem é conferida no código da função. A ordem inversa
    // (trips antes dos itens) formava ciclo com o UPDATE que troca o dia (40P01).
    const [row] = await superSelect<{ def: string }>(
      `select pg_get_functiondef('public.reorder_itinerary_day(uuid, date, uuid[])'::regprocedure) as def`,
    )
    const def = (row?.def ?? '').toLowerCase().replace(/\s+/g, ' ')
    const notAllowed = def.indexOf("message = 'not_allowed'")
    const itemsLock = def.indexOf('order by i.id for update')
    const tripsLock = def.indexOf('from public.trips t where t.id = p_trip_id for no key update')
    const roleRecheck = def.indexOf("m.role in ('owner', 'editor') for share")
    expect(notAllowed).toBeGreaterThan(-1)
    expect(itemsLock).toBeGreaterThan(notAllowed)
    expect(tripsLock).toBeGreaterThan(itemsLock)
    expect(roleRecheck).toBeGreaterThan(tripsLock)
  })

  it('viewer, não membro e viagem inexistente recebem not_allowed (sem vazar)', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    const a = await insertItem(owner, trip, { day: DAY1 })
    for (const user of [viewer, outsider]) {
      await expect(reorder(user, trip, DAY1, [a.id])).rejects.toMatchObject(NOT_ALLOWED)
      // Lista errada também dá not_allowed: não revela o conteúdo do dia.
      await expect(reorder(user, trip, DAY1, [])).rejects.toMatchObject(NOT_ALLOWED)
    }
    await expect(
      reorder(outsider, '00000000-0000-4000-8000-000000000055', DAY1, []),
    ).rejects.toMatchObject(NOT_ALLOWED)
    expect(await itemById(a.id)).toMatchObject([{ position: 1 }])
  })

  it('sem sessão (papel authenticated sem sub) dá not_authenticated', async () => {
    const { trip } = await setup()
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role authenticated')
        await tx.query('select public.reorder_itinerary_day($1, $2, $3)', [trip, DAY1, []])
      }),
    ).rejects.toMatchObject(NOT_AUTHENTICATED)
  })
})

describe('itinerary_items: ciclo de vida', () => {
  it('remover o membro que criou itens NÃO é bloqueado; o item fica com o autor', async () => {
    const { owner, editor, trip } = await setup()
    const item = await insertItem(editor, trip, { title: 'Do editor' })
    expect(
      await mutateAs(
        db,
        owner,
        'delete from public.trip_members where trip_id = $1 and user_id = $2',
        [trip, editor],
      ),
    ).toBe(1)
    expect(await itemById(item.id)).toMatchObject([{ trip_id: trip, created_by: editor }])
    expect(
      await queryAs(db, editor, 'select id from public.itinerary_items where trip_id = $1', [trip]),
    ).toEqual([])
    expect(await update(editor, item.id, "title = 'x'")).toBe(0)
    await expect(reorder(editor, trip, DAY1, [item.id])).rejects.toMatchObject(NOT_ALLOWED)
    expect(await update(owner, item.id, "title = 'Do owner agora'")).toBe(1)
  })

  it('sair da viagem também não é bloqueado pelos itens criados', async () => {
    const { editor, trip } = await setup()
    const item = await insertItem(editor, trip)
    expect(
      await mutateAs(
        db,
        editor,
        'delete from public.trip_members where trip_id = $1 and user_id = $2',
        [trip, editor],
      ),
    ).toBe(1)
    expect(await itemById(item.id)).toMatchObject([{ created_by: editor }])
  })

  it('rebaixado a viewer deixa de escrever e de reordenar na hora', async () => {
    const { owner, editor, trip } = await setup()
    const item = await insertItem(editor, trip)
    expect(
      await mutateAs(
        db,
        owner,
        "update public.trip_members set role = 'viewer' where trip_id = $1 and user_id = $2",
        [trip, editor],
      ),
    ).toBe(1)
    expect(await update(editor, item.id, "title = 'x'")).toBe(0)
    await expect(insertItem(editor, trip)).rejects.toMatchObject(RLS_VIOLATION)
    await expect(reorder(editor, trip, DAY1, [item.id])).rejects.toMatchObject(NOT_ALLOWED)
    expect(
      await queryAs(db, editor, 'select id from public.itinerary_items where id = $1', [item.id]),
    ).toHaveLength(1)
  })

  it('apagar a conta do autor zera created_by (ON DELETE SET NULL) e mantém o item', async () => {
    const { owner, editor, trip } = await setup()
    const item = await insertItem(editor, trip)
    await db.query('delete from auth.users where id = $1', [editor])
    expect(await itemById(item.id)).toMatchObject([{ trip_id: trip, created_by: null }])
    expect(
      await queryAs(db, owner, 'select id from public.itinerary_items where id = $1', [item.id]),
    ).toHaveLength(1)
  })

  it('apagar a viagem apaga itens e lugares em cascata (inclusive itens ligados a lugar)', async () => {
    const { owner, trip } = await setup()
    const place = await insertPlace(owner, trip)
    await insertItem(owner, trip, { place_id: place })
    await insertItem(owner, trip)
    expect(await mutateAs(db, owner, 'delete from public.trips where id = $1', [trip])).toBe(1)
    expect(
      await superSelect('select 1 from public.itinerary_items where trip_id = $1', [trip]),
    ).toHaveLength(0)
    expect(
      await superSelect('select 1 from public.trip_places where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })
})
