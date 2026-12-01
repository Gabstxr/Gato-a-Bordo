// @vitest-environment node
/**
 * Diário (journal_entries + bucket trip-journal): RLS por papel e por autor, imutabilidade,
 * normalização, janela do dia, validação de photo_paths, limite por viagem, ciclo de vida e
 * políticas de Storage.
 */
import { randomUUID } from 'node:crypto'
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addMember,
  asUser,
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
const OUT_OF_WINDOW = err('P0001', 'journal_day_out_of_window')
const TOO_MANY = err('P0001', 'too_many_journal_entries')
const INVALID_PHOTO = err('P0001', 'journal_invalid_photo_path')
const IMMUTABLE = err('42501', 'journal_immutable_field')
const DUPLICATE_ID = { code: '23505', constraint: 'journal_entries_pkey' }
const check = (constraint: string) => ({ code: '23514', constraint })
const BUCKET = 'trip-journal'

// Viagem padrão do harness: 2027-01-10 a 2027-01-20; o diário só aceita esses dias.
const DAY = '2027-01-12'
const WINDOW_FIRST = '2027-01-10'
const WINDOW_LAST = '2027-01-20'

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

interface EntryInput {
  id?: string
  day?: string
  title?: string | null
  body?: string
  photo_paths?: unknown
  created_by?: string | null
}

interface EntryRow {
  id: string
  trip_id: string
  day: string
  title: string | null
  body: string
  photo_paths: string[]
  created_by: string | null
}

const ENTRY_COLUMNS = `id, trip_id, to_char(day, 'YYYY-MM-DD') as day, title, body, photo_paths,
  created_by`

/** Insere como `userId` pelas colunas que o frontend usa; omitidos usam o default. */
async function insertEntry(userId: string, tripId: string, input: EntryInput = {}) {
  const columns = ['trip_id', 'day', 'body']
  const values: unknown[] = [tripId, input.day ?? DAY, input.body ?? 'Chegamos!']
  for (const key of ['id', 'title', 'photo_paths', 'created_by'] as const) {
    if (input[key] !== undefined) {
      columns.push(key)
      values.push(input[key])
    }
  }
  const placeholders = values.map((_, i) => `$${i + 1}`).join(', ')
  const rows = await queryAs<EntryRow>(
    db,
    userId,
    `insert into public.journal_entries (${columns.join(', ')}) values (${placeholders})
     returning ${ENTRY_COLUMNS}`,
    values,
  )
  const row = rows[0]
  if (!row) throw new Error('insertEntry: nenhuma linha')
  return row
}

const superSelect = async <T>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows

const entryById = (id: string) =>
  superSelect<EntryRow>(`select ${ENTRY_COLUMNS} from public.journal_entries where id = $1`, [id])

const update = (userId: string, id: string, set: string, params: unknown[] = []) =>
  mutateAs(db, userId, `update public.journal_entries set ${set} where id = $1`, [id, ...params])

const del = (userId: string, id: string) =>
  mutateAs(db, userId, 'delete from public.journal_entries where id = $1', [id])

const removeMember = (actor: string, tripId: string, userId: string) =>
  mutateAs(db, actor, 'delete from public.trip_members where trip_id = $1 and user_id = $2', [
    tripId,
    userId,
  ])

async function setup() {
  const owner = await signUp(db, 'owner')
  const editor = await signUp(db, 'editor')
  const viewer = await signUp(db, 'viewer')
  const viewer2 = await signUp(db, 'viewer2')
  const outsider = await signUp(db, 'outsider')
  const trip = await createTrip(db, owner)
  await addMember(db, owner, trip, editor, 'editor')
  await addMember(db, owner, trip, viewer, 'viewer')
  await addMember(db, owner, trip, viewer2, 'viewer')
  return { owner, editor, viewer, viewer2, outsider, trip }
}

describe('journal_entries: estrutura e privilégios', () => {
  it('RLS habilitada; anon sem privilégio; grants por coluna para authenticated', async () => {
    const [rls] = await superSelect<{ rls: boolean }>(
      "select relrowsecurity as rls from pg_class where oid = 'public.journal_entries'::regclass",
    )
    expect(rls?.rls).toBe(true)

    const privileges = await superSelect<Record<string, boolean | string>>(
      `select c as column,
              has_column_privilege('authenticated', 'public.journal_entries', c, 'SELECT') as sel,
              has_column_privilege('authenticated', 'public.journal_entries', c, 'INSERT') as ins,
              has_column_privilege('authenticated', 'public.journal_entries', c, 'UPDATE') as upd,
              has_column_privilege('anon', 'public.journal_entries', c, 'SELECT') as anon_sel,
              has_column_privilege('anon', 'public.journal_entries', c, 'INSERT') as anon_ins,
              has_column_privilege('anon', 'public.journal_entries', c, 'UPDATE') as anon_upd
         from unnest(array['id', 'trip_id', 'day', 'title', 'body', 'photo_paths', 'created_by',
                           'created_at', 'updated_at']) c`,
    )
    const row = (sel: boolean, ins: boolean, upd: boolean) => ({
      sel,
      ins,
      upd,
      anon_sel: false,
      anon_ins: false,
      anon_upd: false,
    })
    expect(privileges).toEqual([
      { column: 'id', ...row(true, true, false) },
      { column: 'trip_id', ...row(true, true, false) },
      { column: 'day', ...row(true, true, true) },
      { column: 'title', ...row(true, true, true) },
      { column: 'body', ...row(true, true, true) },
      { column: 'photo_paths', ...row(true, true, true) },
      { column: 'created_by', ...row(true, true, false) },
      { column: 'created_at', ...row(true, false, false) },
      { column: 'updated_at', ...row(true, false, false) },
    ])

    const [table] = await superSelect<Record<string, boolean>>(
      `select has_table_privilege('authenticated', 'public.journal_entries', 'DELETE') as del,
              has_table_privilege('anon', 'public.journal_entries', 'DELETE') as anon_del,
              has_table_privilege('authenticated', 'public.journal_entries', 'TRUNCATE') as trunc,
              has_function_privilege('authenticated',
                'public.journal_entries_before_write()', 'EXECUTE') as trigger_exec,
              has_function_privilege('anon',
                'private.can_upload_journal_photo(text)', 'EXECUTE') as anon_helper`,
    )
    expect(table).toEqual({
      del: true,
      anon_del: false,
      trunc: false,
      trigger_exec: false,
      anon_helper: false,
    })
  })

  it('funções SECURITY DEFINER do diário têm search_path vazio', async () => {
    const rows = await superSelect<{ name: string; config: string[] | null; definer: boolean }>(
      `select p.proname as name, p.proconfig as config, p.prosecdef as definer
         from pg_proc p
        where p.proname in ('journal_entries_before_write', 'can_upload_journal_photo',
                            'can_delete_journal_photo')
        order by p.proname`,
    )
    expect(rows).toHaveLength(3)
    for (const r of rows) {
      expect(r.definer).toBe(true)
      expect(r.config).toEqual(['search_path=""'])
    }
  })

  it('anon não lê nem grava', async () => {
    const { trip } = await setup()
    await expect(queryAsAnon(db, 'select id from public.journal_entries')).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(
      queryAsAnon(
        db,
        'insert into public.journal_entries (trip_id, day, body) values ($1, $2, $3)',
        [trip, DAY, 'X'],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })
})

describe('journal_entries: INSERT', () => {
  it('owner, editor e viewer criam; created_by default e normalização', async () => {
    const { owner, editor, viewer, trip } = await setup()

    const a = await insertEntry(owner, trip, {
      title: '  Primeiro dia \n',
      body: '\n  Chegamos cedo.\n\n  Choveu à tarde.  \t',
    })
    expect(a).toMatchObject({
      trip_id: trip,
      day: DAY,
      title: 'Primeiro dia',
      body: 'Chegamos cedo.\n\n  Choveu à tarde.',
      photo_paths: [],
      created_by: owner,
    })

    expect(await insertEntry(editor, trip, { title: '   ' })).toMatchObject({
      title: null,
      created_by: editor,
    })
    expect(await insertEntry(viewer, trip, { title: '' })).toMatchObject({
      title: null,
      created_by: viewer,
    })
  })

  it('não membro não cria (RLS)', async () => {
    const { outsider, trip } = await setup()
    await expect(insertEntry(outsider, trip)).rejects.toMatchObject(RLS_VIOLATION)
    expect(
      await superSelect('select 1 from public.journal_entries where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })

  it('created_by precisa ser o próprio usuário', async () => {
    const { owner, viewer, trip } = await setup()
    await expect(insertEntry(viewer, trip, { created_by: owner })).rejects.toMatchObject(
      RLS_VIOLATION,
    )
    await expect(insertEntry(viewer, trip, { created_by: null })).rejects.toMatchObject(
      RLS_VIOLATION,
    )
  })

  it('aceita o id gerado pelo cliente; reenvio com o mesmo id dá conflito, não duplica', async () => {
    const { viewer, trip } = await setup()
    const id = randomUUID()
    expect(await insertEntry(viewer, trip, { id })).toMatchObject({ id })
    await expect(insertEntry(viewer, trip, { id })).rejects.toMatchObject(DUPLICATE_ID)
    expect(
      await superSelect('select 1 from public.journal_entries where trip_id = $1', [trip]),
    ).toHaveLength(1)
  })

  it.each<[string, EntryInput, string]>([
    ['título com 121', { title: 'a'.repeat(121) }, 'journal_entries_title_length'],
    ['corpo vazio', { body: '' }, 'journal_entries_body_length'],
    ['corpo só com espaços', { body: ' \n\t ' }, 'journal_entries_body_length'],
    ['corpo com 10001', { body: 'a'.repeat(10001) }, 'journal_entries_body_length'],
  ])('recusa: %s', async (_label, input, constraint) => {
    const { owner, trip } = await setup()
    await expect(insertEntry(owner, trip, input)).rejects.toMatchObject(check(constraint))
  })

  it('aceita os limites exatos (contados depois de aparar)', async () => {
    const { owner, trip } = await setup()
    const row = await insertEntry(owner, trip, {
      title: `  ${'a'.repeat(120)}  `,
      body: `\n${'b'.repeat(10000)}\n`,
    })
    expect(row.title).toHaveLength(120)
    expect(row.body).toHaveLength(10000)
  })

  it('corpo null é recusado (not null)', async () => {
    const { owner, trip } = await setup()
    await expect(
      queryAs(
        db,
        owner,
        'insert into public.journal_entries (trip_id, day, body) values ($1, $2, null)',
        [trip, DAY],
      ),
    ).rejects.toMatchObject({ code: '23502' })
  })
})

describe('journal_entries: janela do dia', () => {
  it('aceita só os dias da viagem (start_date a end_date) e recusa fora disso', async () => {
    const { owner, viewer, trip } = await setup()
    await insertEntry(owner, trip, { day: WINDOW_FIRST })
    await insertEntry(viewer, trip, { day: WINDOW_LAST })
    await expect(insertEntry(owner, trip, { day: '2027-01-09' })).rejects.toMatchObject(
      OUT_OF_WINDOW,
    )
    await expect(insertEntry(viewer, trip, { day: '2027-01-21' })).rejects.toMatchObject(
      OUT_OF_WINDOW,
    )
  })

  it('UPDATE que troca o dia confere a janela; manter o dia não', async () => {
    const { owner, editor, trip } = await setup()
    const entry = await insertEntry(editor, trip, { day: WINDOW_FIRST })
    await expect(update(editor, entry.id, "day = '2027-01-21'")).rejects.toMatchObject(
      OUT_OF_WINDOW,
    )
    expect(await update(editor, entry.id, "day = '2027-01-15'")).toBe(1)

    // Encurtar a viagem deixa a entrada fora da janela; ela continua editável sem trocar o dia.
    const old = await insertEntry(editor, trip, { day: WINDOW_FIRST })
    expect(
      await mutateAs(
        db,
        owner,
        "update public.trips set start_date = '2027-06-01', end_date = '2027-06-05' where id = $1",
        [trip],
      ),
    ).toBe(1)
    expect(await update(editor, old.id, "body = 'Editada'")).toBe(1)
    expect(await entryById(old.id)).toMatchObject([{ day: WINDOW_FIRST, body: 'Editada' }])
  })

  it('não membro recebe erro de RLS, não a janela (sem oráculo das datas)', async () => {
    const { outsider, trip } = await setup()
    await expect(insertEntry(outsider, trip, { day: '1990-01-01' })).rejects.toMatchObject(
      RLS_VIOLATION,
    )
  })
})

describe('journal_entries: photo_paths', () => {
  it('aceita até 6 caminhos válidos na pasta da própria entrada', async () => {
    const { viewer, trip } = await setup()
    const id = randomUUID()
    const paths = ['a.jpg', 'b.jpeg', 'c.png', 'd.webp', 'IMG_0001-x.jpg', 'e.f.png'].map(
      (n) => `${trip}/${id}/${n}`,
    )
    expect(await insertEntry(viewer, trip, { id, photo_paths: paths })).toMatchObject({
      photo_paths: paths,
    })
  })

  it.each<[string, (trip: string, id: string, other: string) => unknown]>([
    ['outra viagem', (_t, id, other) => [`${other}/${id}/a.jpg`]],
    ['outra entrada', (t, _id, other) => [`${t}/${other}/a.jpg`]],
    ['sem pasta da entrada', (t) => [`${t}/a.jpg`]],
    ['subpasta', (t, id) => [`${t}/${id}/sub/a.jpg`]],
    ['com ..', (t, id) => [`${t}/${id}/..jpg`]],
    ['com .. no meio', (t, id) => [`${t}/${id}/a..b.jpg`]],
    ['traversal', (t, id) => [`${t}/${id}/../x/a.jpg`]],
    ['extensão gif', (t, id) => [`${t}/${id}/a.gif`]],
    ['extensão maiúscula', (t, id) => [`${t}/${id}/a.JPG`]],
    ['sem nome', (t, id) => [`${t}/${id}/.jpg`]],
    ['caractere inválido', (t, id) => [`${t}/${id}/a b.jpg`]],
    ['uuid em maiúsculas', (t, id) => [`${t.toUpperCase()}/${id}/a.jpg`]],
    ['repetido', (t, id) => [`${t}/${id}/a.jpg`, `${t}/${id}/a.jpg`]],
    ['null', (t, id) => [`${t}/${id}/a.jpg`, null]],
    ['nome com 121', (t, id) => [`${t}/${id}/${'a'.repeat(117)}.jpg`]],
  ])('recusa: %s', async (_label, build) => {
    const { owner, trip } = await setup()
    const id = randomUUID()
    await expect(
      insertEntry(owner, trip, { id, photo_paths: build(trip, id, randomUUID()) }),
    ).rejects.toMatchObject(INVALID_PHOTO)
  })

  it('mais de 6 dá check; array multidimensional é caminho inválido', async () => {
    const { owner, trip } = await setup()
    const id = randomUUID()
    const seven = Array.from({ length: 7 }, (_, i) => `${trip}/${id}/${i}.jpg`)
    await expect(insertEntry(owner, trip, { id, photo_paths: seven })).rejects.toMatchObject(
      check('journal_entries_photo_paths_count'),
    )
    const id2 = randomUUID()
    await expect(
      queryAs(
        db,
        owner,
        `insert into public.journal_entries (id, trip_id, day, body, photo_paths)
         values ($1, $2, $3, 'x', array[array[$4], array[$5]])`,
        [id2, trip, DAY, `${trip}/${id2}/a.jpg`, `${trip}/${id2}/b.jpg`],
      ),
    ).rejects.toMatchObject(INVALID_PHOTO)
  })

  it('photo_paths null é recusado (not null)', async () => {
    const { owner, trip } = await setup()
    await expect(insertEntry(owner, trip, { photo_paths: null })).rejects.toMatchObject({
      code: '23502',
    })
  })

  it('UPDATE de photo_paths também é validado', async () => {
    const { editor, trip } = await setup()
    const entry = await insertEntry(editor, trip)
    const good = `${trip}/${entry.id}/a.webp`
    expect(await update(editor, entry.id, 'photo_paths = $2', [[good]])).toBe(1)
    await expect(
      update(editor, entry.id, 'photo_paths = $2', [[good, `${trip}/${randomUUID()}/b.jpg`]]),
    ).rejects.toMatchObject(INVALID_PHOTO)
    expect(await update(editor, entry.id, "photo_paths = '{}'")).toBe(1)
    expect(await entryById(entry.id)).toMatchObject([{ photo_paths: [] }])
  })
})

describe('journal_entries: SELECT', () => {
  it('membros de qualquer papel leem as entradas de todos; não membro recebe 0 linhas', async () => {
    const { owner, editor, viewer, viewer2, outsider, trip } = await setup()
    const a = await insertEntry(viewer, trip)
    const b = await insertEntry(editor, trip)
    const select = 'select id from public.journal_entries where trip_id = $1 order by id'
    const expected = [{ id: a.id }, { id: b.id }].sort((x, y) => x.id.localeCompare(y.id))
    for (const user of [owner, editor, viewer, viewer2]) {
      expect(await queryAs(db, user, select, [trip])).toEqual(expected)
    }
    expect(await queryAs(db, outsider, select, [trip])).toEqual([])
    expect(await queryAs(db, outsider, 'select id from public.journal_entries')).toEqual([])
  })
})

describe('journal_entries: UPDATE', () => {
  it('o autor edita (inclusive viewer); updated_at avança', async () => {
    const { viewer, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    const [before] = await superSelect<{ updated_at: string }>(
      'select updated_at from public.journal_entries where id = $1',
      [entry.id],
    )
    expect(
      await update(viewer, entry.id, "title = ' Novo ', body = ' Texto novo ', day = $2", [
        '2027-01-13',
      ]),
    ).toBe(1)
    expect(await entryById(entry.id)).toMatchObject([
      { title: 'Novo', body: 'Texto novo', day: '2027-01-13', created_by: viewer },
    ])
    const [after] = await superSelect<{ updated_at: string }>(
      'select updated_at from public.journal_entries where id = $1',
      [entry.id],
    )
    expect(new Date(after?.updated_at ?? 0).getTime()).toBeGreaterThan(
      new Date(before?.updated_at ?? 0).getTime(),
    )
  })

  it('outro autor, owner, editor e não membro não editam a entrada alheia (0 linhas)', async () => {
    const { owner, editor, viewer, viewer2, outsider, trip } = await setup()
    const entry = await insertEntry(viewer, trip, { body: 'Original' })
    await insertEntry(viewer2, trip, { body: 'Da outra pessoa' })
    for (const user of [viewer2, owner, editor, outsider]) {
      expect(await update(user, entry.id, "body = 'Invadida'")).toBe(0)
    }
    expect(await entryById(entry.id)).toMatchObject([{ body: 'Original' }])
  })

  it('id, trip_id e created_by: API recebe permission denied; superuser, journal_immutable_field', async () => {
    const { owner, viewer, trip } = await setup()
    const otherTrip = await createTrip(db, owner)
    const entry = await insertEntry(viewer, trip)

    await expect(update(viewer, entry.id, 'trip_id = $2', [otherTrip])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(update(viewer, entry.id, 'created_by = $2', [owner])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(update(viewer, entry.id, 'id = gen_random_uuid()')).rejects.toMatchObject(
      PERMISSION_DENIED,
    )

    for (const [set, param] of [
      ['trip_id = $2', otherTrip],
      ['created_by = $2', owner],
      ['id = $2', randomUUID()],
    ] as const) {
      await expect(
        db.query(`update public.journal_entries set ${set} where id = $1`, [entry.id, param]),
      ).rejects.toMatchObject(IMMUTABLE)
    }
    await expect(
      db.query('update public.journal_entries set created_by = null where id = $1', [entry.id]),
    ).rejects.toMatchObject(IMMUTABLE)
    expect(await entryById(entry.id)).toMatchObject([
      { id: entry.id, trip_id: trip, created_by: viewer },
    ])
  })
})

describe('journal_entries: DELETE', () => {
  it('o autor apaga a sua; outro membro não apaga a alheia; owner apaga qualquer uma', async () => {
    const { owner, editor, viewer, viewer2, outsider, trip } = await setup()
    const mine = await insertEntry(viewer, trip)
    const theirs = await insertEntry(viewer2, trip)
    const editors = await insertEntry(editor, trip)

    for (const user of [viewer2, editor, outsider]) {
      expect(await del(user, mine.id)).toBe(0)
    }
    expect(await del(viewer, theirs.id)).toBe(0)
    expect(await entryById(mine.id)).toHaveLength(1)

    expect(await del(viewer, mine.id)).toBe(1)
    expect(await del(owner, theirs.id)).toBe(1)
    expect(await del(owner, editors.id)).toBe(1)
    expect(
      await superSelect('select 1 from public.journal_entries where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })
})

describe('journal_entries: limite de 1000 por viagem', () => {
  it('a 1001ª entrada dá too_many_journal_entries (API e superuser); outra viagem não', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    await db.query(
      `insert into public.journal_entries (trip_id, day, body, created_by)
       select $1, $2, 'Entrada ' || g, $3 from generate_series(1, 999) g`,
      [trip, DAY, owner],
    )
    await insertEntry(viewer, trip, { body: 'Milésima' })
    await expect(insertEntry(viewer, trip, { body: 'Excesso' })).rejects.toMatchObject(TOO_MANY)
    await expect(
      db.query(
        'insert into public.journal_entries (trip_id, day, body, created_by) values ($1, $2, $3, $4)',
        [trip, DAY, 'Excesso', owner],
      ),
    ).rejects.toMatchObject(TOO_MANY)
    // Não membro continua recebendo erro de RLS (o trigger não revela a contagem).
    await expect(insertEntry(outsider, trip)).rejects.toMatchObject(RLS_VIOLATION)

    const otherTrip = await createTrip(db, owner)
    await insertEntry(owner, otherTrip)

    // Editar não conta como nova; apagar libera espaço.
    const [any] = await superSelect<{ id: string }>(
      'select id from public.journal_entries where trip_id = $1 and created_by = $2 limit 1',
      [trip, owner],
    )
    expect(await update(owner, any?.id ?? '', "body = 'ok'")).toBe(1)
    expect(await del(owner, any?.id ?? '')).toBe(1)
    await insertEntry(owner, trip, { body: 'Agora cabe' })
  }, 30_000)
})

describe('journal_entries: ciclo de vida', () => {
  it('remover o autor NÃO é bloqueado; a entrada fica, o grupo vê, o ex-membro perde o acesso', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const entry = await insertEntry(editor, trip)

    expect(await removeMember(owner, trip, editor)).toBe(1)
    expect(await entryById(entry.id)).toMatchObject([{ trip_id: trip, created_by: editor }])
    expect(
      await queryAs(db, viewer, 'select id from public.journal_entries where id = $1', [entry.id]),
    ).toHaveLength(1)

    // Ex-membro: não lê, não edita, não apaga, não cria.
    expect(
      await queryAs(db, editor, 'select id from public.journal_entries where trip_id = $1', [trip]),
    ).toEqual([])
    expect(await update(editor, entry.id, "body = 'x'")).toBe(0)
    expect(await del(editor, entry.id)).toBe(0)
    await expect(insertEntry(editor, trip)).rejects.toMatchObject(RLS_VIOLATION)

    // O owner modera a entrada que ficou.
    expect(await del(owner, entry.id)).toBe(1)
  })

  it('sair da viagem também não é bloqueado pelas entradas escritas', async () => {
    const { viewer, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    expect(await removeMember(viewer, trip, viewer)).toBe(1)
    expect(await entryById(entry.id)).toMatchObject([{ created_by: viewer }])
  })

  it('apagar a conta do autor zera created_by (ON DELETE SET NULL) e mantém a entrada', async () => {
    const { owner, viewer, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    await db.query('delete from auth.users where id = $1', [viewer])
    expect(await entryById(entry.id)).toMatchObject([{ trip_id: trip, created_by: null }])
    expect(
      await queryAs(db, owner, 'select id from public.journal_entries where id = $1', [entry.id]),
    ).toHaveLength(1)
    // Sem autor, só o owner apaga.
    expect(await del(owner, entry.id)).toBe(1)
  })

  it('apagar a viagem apaga as entradas em cascata', async () => {
    const { owner, viewer, trip } = await setup()
    await insertEntry(viewer, trip)
    expect(await mutateAs(db, owner, 'delete from public.trips where id = $1', [trip])).toBe(1)
    expect(
      await superSelect('select 1 from public.journal_entries where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })
})

describe('bucket trip-journal', () => {
  /**
   * Simula o upload (a Storage API grava em storage.objects com o JWT do usuário, preenchendo
   * owner_id e, por compatibilidade, o owner obsoleto).
   */
  const upload = (userId: string, name: string, bucket = BUCKET) =>
    mutateAs(
      db,
      userId,
      'insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3, $4)',
      [bucket, name, userId, userId],
    )

  /** Upload com colunas de dono escolhidas (owner obsoleto e/ou owner_id). */
  const uploadWithOwners = (
    userId: string,
    name: string,
    owner: string | null,
    ownerId: string | null,
  ) =>
    mutateAs(
      db,
      userId,
      'insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3, $4)',
      [BUCKET, name, owner, ownerId],
    )

  /** A transação atual segura a advisory lock da pasta <trip>/<entry>? */
  const HOLDS_FOLDER_LOCK = `select exists (
      select 1 from pg_locks l
       where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.objsubid = 1
         and ((l.classid::bigint << 32) | l.objid::bigint) = hashtextextended($1, 0)
    ) as held`

  const removeObject = (userId: string, name: string) =>
    mutateAs(db, userId, 'delete from storage.objects where bucket_id = $1 and name = $2', [
      BUCKET,
      name,
    ])

  const objectExists = async (name: string) =>
    (
      await superSelect('select 1 from storage.objects where bucket_id = $1 and name = $2', [
        BUCKET,
        name,
      ])
    ).length === 1

  it('é privado, limitado a 8 MB e a imagens jpeg/png/webp', async () => {
    const rows = await superSelect<{
      public: boolean
      file_size_limit: number
      allowed_mime_types: string[]
    }>('select public, file_size_limit, allowed_mime_types from storage.buckets where id = $1', [
      BUCKET,
    ])
    expect(rows).toEqual([
      {
        public: false,
        file_size_limit: 8 * 1024 * 1024,
        allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'],
      },
    ])
  })

  it('o autor sobe fotos na pasta da própria entrada (inclusive viewer)', async () => {
    const { owner, viewer, trip } = await setup()
    const a = await insertEntry(viewer, trip)
    const b = await insertEntry(owner, trip)
    expect(await upload(viewer, `${trip}/${a.id}/1.jpg`)).toBe(1)
    expect(await upload(owner, `${trip}/${b.id}/1.webp`)).toBe(1)
  })

  it('upload para entrada que ainda não existe é negado (sem reserva de id)', async () => {
    const { viewer, trip } = await setup()
    await expect(upload(viewer, `${trip}/${randomUUID()}/1.jpg`)).rejects.toMatchObject(
      RLS_VIOLATION,
    )
  })

  it('ninguém sobe na entrada alheia: outro autor, owner, editor e não membro', async () => {
    const { owner, editor, viewer, viewer2, outsider, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    await insertEntry(viewer2, trip)
    for (const user of [viewer2, owner, editor, outsider]) {
      await expect(upload(user, `${trip}/${entry.id}/x.jpg`)).rejects.toMatchObject(RLS_VIOLATION)
    }
  })

  it('o id da entrada precisa ser da viagem do 1º segmento', async () => {
    const { owner, viewer, trip } = await setup()
    const otherTrip = await createTrip(db, owner)
    await addMember(db, owner, otherTrip, viewer, 'viewer')
    const entry = await insertEntry(viewer, trip)
    await expect(upload(viewer, `${otherTrip}/${entry.id}/x.jpg`)).rejects.toMatchObject(
      RLS_VIOLATION,
    )
  })

  it('ex-membro não sobe mais na própria entrada', async () => {
    const { owner, editor, trip } = await setup()
    const entry = await insertEntry(editor, trip)
    await removeMember(owner, trip, editor)
    await expect(upload(editor, `${trip}/${entry.id}/x.jpg`)).rejects.toMatchObject(RLS_VIOLATION)
  })

  it.each([
    (t: string, e: string) => `${t}/${e}/x.gif`,
    (t: string, e: string) => `${t}/${e}/x.JPG`,
    (t: string, e: string) => `${t}/${e}/..jpg`,
    (t: string, e: string) => `${t}/${e}/.jpg`,
    (t: string, e: string) => `${t}/${e}/sub/x.jpg`,
    (t: string, e: string) => `${t}/${e}/`,
    (t: string, _e: string) => `${t}/x.jpg`,
    (t: string, e: string) => `${t.toUpperCase()}/${e}/x.jpg`,
    (t: string, e: string) => `${t}/${e.toUpperCase()}/x.jpg`,
    (_t: string, e: string) => `nao-e-uuid/${e}/x.jpg`,
    (t: string) => `${t}/nao-e-uuid/x.jpg`,
    (t: string, e: string) => `../${t}/${e}/x.jpg`,
  ])('nega caminho inválido #%# sem erro de cast', async (build) => {
    const { viewer, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    await expect(upload(viewer, build(trip, entry.id))).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('no máximo 12 objetos por pasta de entrada', async () => {
    const { viewer, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    for (let i = 0; i < 12; i += 1) {
      expect(await upload(viewer, `${trip}/${entry.id}/${i}.jpg`)).toBe(1)
    }
    await expect(upload(viewer, `${trip}/${entry.id}/12.jpg`)).rejects.toMatchObject(RLS_VIOLATION)
    // Apagar um libera espaço.
    expect(await removeObject(viewer, `${trip}/${entry.id}/0.jpg`)).toBe(1)
    expect(await upload(viewer, `${trip}/${entry.id}/12.jpg`)).toBe(1)
  })

  it('o teto de 12 é serializado: o upload segura a advisory lock da pasta até o fim da transação', async () => {
    // O PGlite tem uma conexão só: não dá para disputar a trava. Confere-se que ela é pedida
    // (com a chave da pasta), mantida até o fim da transação e que a função é VOLATILE (snapshot
    // novo no count(*) depois de esperar). A disputa real fica para o Postgres do Supabase CLI.
    const { viewer, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    const other = await insertEntry(viewer, trip)
    const folder = `${trip}/${entry.id}`

    const [held] = await asUser(db, viewer, async (tx) => {
      await tx.query(
        'insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)',
        [BUCKET, `${folder}/a.jpg`, viewer],
      )
      const own = (await tx.query<{ held: boolean }>(HOLDS_FOLDER_LOCK, [folder])).rows[0]
      const otherFolder = (
        await tx.query<{ held: boolean }>(HOLDS_FOLDER_LOCK, [`${trip}/${other.id}`])
      ).rows[0]
      return [{ own: own?.held, otherFolder: otherFolder?.held }]
    })
    expect(held).toEqual({ own: true, otherFolder: false })

    // Depois do commit a trava é liberada.
    const [after] = await superSelect<{ held: boolean }>(HOLDS_FOLDER_LOCK, [folder])
    expect(after?.held).toBe(false)

    const [fn] = await superSelect<{ volatility: string }>(
      `select provolatile as volatility from pg_proc
        where oid = 'private.can_upload_journal_photo(text)'::regprocedure`,
    )
    expect(fn?.volatility).toBe('v')
  })

  it('quem não é o autor membro não pega a trava da pasta alheia', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    const name = `${trip}/${entry.id}/a.jpg`
    for (const user of [owner, outsider]) {
      const result = await asUser(db, user, async (tx) => {
        const allowed = (
          await tx.query<{ ok: boolean }>('select private.can_upload_journal_photo($1) as ok', [
            name,
          ])
        ).rows[0]?.ok
        const held = (await tx.query<{ held: boolean }>(HOLDS_FOLDER_LOCK, [`${trip}/${entry.id}`]))
          .rows[0]?.held
        return { allowed, held }
      })
      expect(result).toEqual({ allowed: false, held: false })
    }
  })

  it('as políticas valem só para o bucket trip-journal', async () => {
    const { viewer, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    await db.query(
      "insert into storage.buckets (id, name) values ('outro', 'outro') on conflict do nothing",
    )
    await expect(upload(viewer, `${trip}/${entry.id}/x.jpg`, 'outro')).rejects.toMatchObject(
      RLS_VIOLATION,
    )
    // O caminho de duas pastas também não serve no trip-covers (viewer não sobe capa).
    await expect(
      mutateAs(
        db,
        viewer,
        'insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)',
        ['trip-covers', `${trip}/x.jpg`, viewer],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('membros leem (inclusive viewer); não membro e ex-membro não', async () => {
    const { owner, editor, viewer, viewer2, outsider, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    const name = `${trip}/${entry.id}/1.png`
    await upload(viewer, name)
    const select = 'select name from storage.objects where bucket_id = $1 and name = $2'
    for (const user of [owner, editor, viewer, viewer2]) {
      expect(await queryAs(db, user, select, [BUCKET, name])).toHaveLength(1)
    }
    expect(await queryAs(db, outsider, select, [BUCKET, name])).toHaveLength(0)
    expect(
      await queryAs(db, outsider, 'select 1 from storage.objects where bucket_id = $1', [BUCKET]),
    ).toHaveLength(0)
    await removeMember(owner, trip, editor)
    expect(await queryAs(db, editor, select, [BUCKET, name])).toHaveLength(0)
  })

  it('apagar: o autor e o owner sim; outro membro e não membro não', async () => {
    const { owner, editor, viewer, viewer2, outsider, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    const a = `${trip}/${entry.id}/a.jpg`
    const b = `${trip}/${entry.id}/b.jpg`
    await upload(viewer, a)
    await upload(viewer, b)

    for (const user of [viewer2, editor, outsider]) {
      expect(await removeObject(user, a)).toBe(0)
    }
    expect(await objectExists(a)).toBe(true)
    expect(await removeObject(viewer, a)).toBe(1)
    expect(await removeObject(owner, b)).toBe(1)
  })

  it('quem subiu apaga o órfão depois que a entrada some', async () => {
    const { owner, viewer, viewer2, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    const a = `${trip}/${entry.id}/a.jpg`
    const b = `${trip}/${entry.id}/b.jpg`
    await upload(viewer, a)
    await upload(viewer, b)
    // O owner modera e apaga a entrada; os arquivos ficam no bucket.
    expect(await del(owner, entry.id)).toBe(1)
    expect(await objectExists(a)).toBe(true)

    expect(await removeObject(viewer2, a)).toBe(0)
    expect(await removeObject(viewer, a)).toBe(1)
    expect(await removeObject(owner, b)).toBe(1)
  })

  it('quem subiu é lido de coalesce(owner_id, owner::text)', async () => {
    const { owner, viewer, viewer2, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    const modern = `${trip}/${entry.id}/modern.jpg`
    const legacy = `${trip}/${entry.id}/legacy.jpg`
    const mixed = `${trip}/${entry.id}/mixed.jpg`
    expect(await uploadWithOwners(viewer, modern, null, viewer)).toBe(1)
    expect(await uploadWithOwners(viewer, legacy, viewer, null)).toBe(1)
    // owner_id prevalece sobre o owner obsoleto.
    expect(await uploadWithOwners(viewer, mixed, viewer2, viewer)).toBe(1)
    // A entrada some: só sobra o critério "quem subiu" (além do owner da viagem).
    expect(await del(owner, entry.id)).toBe(1)

    expect(await removeObject(viewer2, mixed)).toBe(0)
    for (const name of [modern, legacy, mixed]) {
      expect(await removeObject(viewer, name)).toBe(1)
    }
  })

  it('ex-membro não apaga mais (nem o que subiu); o owner limpa', async () => {
    const { owner, editor, trip } = await setup()
    const entry = await insertEntry(editor, trip)
    const a = `${trip}/${entry.id}/a.jpg`
    await upload(editor, a)
    await removeMember(owner, trip, editor)
    expect(await removeObject(editor, a)).toBe(0)
    expect(await removeObject(owner, a)).toBe(1)
  })

  it('sem UPDATE: nem renomear nem upsert', async () => {
    const { viewer, owner, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    const name = `${trip}/${entry.id}/a.jpg`
    await upload(viewer, name)
    for (const user of [viewer, owner]) {
      expect(
        await mutateAs(
          db,
          user,
          "update storage.objects set name = name || '.bak' where bucket_id = $1 and name = $2",
          [BUCKET, name],
        ),
      ).toBe(0)
    }
    await expect(
      mutateAs(
        db,
        viewer,
        `insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)
         on conflict (bucket_id, name) do update set owner = excluded.owner`,
        [BUCKET, name, viewer],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
    expect(await objectExists(name)).toBe(true)
  })

  it('anon não lê, não sobe e não apaga', async () => {
    const { viewer, trip } = await setup()
    const entry = await insertEntry(viewer, trip)
    const name = `${trip}/${entry.id}/a.jpg`
    await upload(viewer, name)
    expect(
      await queryAsAnon(db, 'select 1 from storage.objects where bucket_id = $1', [BUCKET]),
    ).toHaveLength(0)
    await expect(
      queryAsAnon(db, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [
        BUCKET,
        `${trip}/${entry.id}/b.jpg`,
      ]),
    ).rejects.toMatchObject(RLS_VIOLATION)
    await queryAsAnon(db, 'delete from storage.objects where bucket_id = $1', [BUCKET])
    expect(await objectExists(name)).toBe(true)
  })

  it('fluxo completo: criar sem fotos, subir, gravar photo_paths, trocar e apagar', async () => {
    const { viewer, trip } = await setup()
    const id = randomUUID()
    await insertEntry(viewer, trip, { id })
    const a = `${trip}/${id}/a.jpg`
    const b = `${trip}/${id}/b.png`
    expect(await upload(viewer, a)).toBe(1)
    expect(await upload(viewer, b)).toBe(1)
    expect(await update(viewer, id, 'photo_paths = $2', [[a, b]])).toBe(1)

    // Remover b: primeiro tira do photo_paths, depois apaga o arquivo.
    expect(await update(viewer, id, 'photo_paths = $2', [[a]])).toBe(1)
    expect(await removeObject(viewer, b)).toBe(1)

    // Apagar a entrada e depois os arquivos (o autor ainda é o dono do objeto).
    expect(await del(viewer, id)).toBe(1)
    expect(await removeObject(viewer, a)).toBe(1)
    expect(
      await superSelect('select 1 from storage.objects where bucket_id = $1 and name like $2', [
        BUCKET,
        `${trip}/${id}/%`,
      ]),
    ).toHaveLength(0)
  })
})
