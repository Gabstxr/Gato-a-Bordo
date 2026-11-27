// @vitest-environment node
/**
 * Realtime Broadcast (migration 20261201000001_realtime_broadcast.sql): avisos {table, op}
 * no tópico privado trip:<id> e autorização de leitura em realtime.messages.
 *
 * O schema realtime é um stub (harness.ts): realtime.send insere em realtime.messages e
 * realtime.topic() lê a GUC realtime.topic. A autorização do servidor Realtime é simulada
 * com um SELECT em realtime.messages como o usuário, com realtime.topic = tópico do canal.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  addMember,
  asAnon,
  asUser,
  createInvite,
  createTestDb,
  createTrip,
  mutateAs,
  queryAs,
  signUp,
} from './harness.ts'

const RLS_VIOLATION = { code: '42501', message: expect.stringMatching(/row-level security/) }

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

beforeEach(async () => {
  await clearMessages()
})

interface Message {
  topic: string
  event: string
  payload: { table: string; op: string }
  private: boolean
  extension: string
}

async function clearMessages() {
  await db.query('delete from realtime.messages')
}

async function allMessages(): Promise<Message[]> {
  return (
    await db.query<Message>(
      'select topic, event, payload, private, extension from realtime.messages order by inserted_at, id',
    )
  ).rows
}

/** Avisos {table, op} de uma viagem, ordenados para comparar como conjunto. */
async function changes(trip: string): Promise<string[]> {
  const rows = (await allMessages()).filter((m) => m.topic === `trip:${trip}`)
  return rows.map((m) => `${m.payload.table}/${m.payload.op}`).sort()
}

/** Viagem de 2027-01-10 a 2027-01-20 com owner, editor e viewer; outsider fora dela. */
async function setup() {
  const owner = await signUp(db, 'owner')
  const editor = await signUp(db, 'editor')
  const viewer = await signUp(db, 'viewer')
  const outsider = await signUp(db, 'outsider')
  const trip = await createTrip(db, owner)
  await addMember(db, owner, trip, editor, 'editor')
  await addMember(db, owner, trip, viewer, 'viewer')
  await clearMessages()
  return { owner, editor, viewer, outsider, trip }
}

function createExpense(actor: string, trip: string, paidBy: string) {
  return queryAs<{ id: string }>(
    db,
    actor,
    `select public.create_expense($1, $2, 100, 'Jantar', 'alimentacao', '2027-01-12',
                                  'by_amount', $3::jsonb) as id`,
    [trip, paidBy, JSON.stringify([{ user_id: paidBy, amount_cents: 100 }])],
  )
}

async function insertItem(actor: string, trip: string, title: string) {
  const [row] = await queryAs<{ id: string }>(
    db,
    actor,
    "insert into public.itinerary_items (trip_id, day, title) values ($1, '2027-01-12', $2) returning id",
    [trip, title],
  )
  if (row === undefined) throw new Error('item não criado')
  return row.id
}

/** SELECT em realtime.messages como o usuário, com o tópico do canal definido. */
function visibleAs(userId: string, channelTopic: string) {
  return asUser(db, userId, async (tx) => {
    await tx.query("select set_config('realtime.topic', $1, true)", [channelTopic])
    return (await tx.query<{ topic: string }>('select topic from realtime.messages')).rows
  })
}

function visibleAsAnon(channelTopic: string) {
  return asAnon(db, async (tx) => {
    await tx.query("select set_config('realtime.topic', $1, true)", [channelTopic])
    return (await tx.query<{ topic: string }>('select topic from realtime.messages')).rows
  })
}

async function seedMessage(topic: string, extension = 'broadcast') {
  await db.query(
    `insert into realtime.messages (topic, extension, event, payload, private)
     values ($1, $2, 'change', '{"table":"expenses","op":"INSERT"}', true)`,
    [topic, extension],
  )
}

describe('estrutura', () => {
  it('funções SECURITY DEFINER só nos triggers, com search_path vazio e sem EXECUTE para clientes', async () => {
    const { rows } = await db.query<{
      name: string
      secdef: boolean
      config: string[] | null
      anon: boolean
      auth: boolean
      pub: boolean
    }>(
      `select p.proname as name, p.prosecdef as secdef, p.proconfig as config,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
              exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                      where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'private' and p.proname like 'realtime_%'
       order by p.proname`,
    )
    expect(rows).toEqual([
      {
        name: 'realtime_broadcast_trip_change',
        secdef: false,
        config: ['search_path=""'],
        anon: false,
        auth: false,
        pub: false,
      },
      {
        name: 'realtime_notify_trip',
        secdef: true,
        config: ['search_path=""'],
        anon: false,
        auth: false,
        pub: false,
      },
      {
        name: 'realtime_notify_trip_rows',
        secdef: true,
        config: ['search_path=""'],
        anon: false,
        auth: false,
        pub: false,
      },
    ])
  })

  it('triggers em todas as tabelas do contrato e em nenhuma outra', async () => {
    const { rows } = await db.query<{ tgname: string }>(
      `select t.tgname from pg_trigger t
       join pg_proc p on p.oid = t.tgfoid
       where p.proname in ('realtime_notify_trip_rows', 'realtime_notify_trip')
       order by t.tgname`,
    )
    const tables = [
      'expense_splits',
      'expenses',
      'itinerary_items',
      'journal_entries',
      'settlements',
      'trip_households',
      'trip_members',
      'trip_places',
    ]
    const expected = [
      ...tables.flatMap((t) => [
        `${t}_realtime_delete`,
        `${t}_realtime_insert`,
        `${t}_realtime_update`,
      ]),
      'trips_realtime_delete',
      'trips_realtime_update',
    ].sort()
    expect(rows.map((r) => r.tgname)).toEqual(expected)
  })

  it('uma única política em realtime.messages: SELECT para authenticated', async () => {
    const { rows } = await db.query<{ cmd: string; roles: string[] }>(
      `select cmd, roles::text[] as roles from pg_policies
       where schemaname = 'realtime' and tablename = 'messages'`,
    )
    expect(rows).toEqual([{ cmd: 'SELECT', roles: ['authenticated'] }])
  })

  it('expenses e settlements saem da publicação supabase_realtime', async () => {
    const { rows } = await db.query<{ tablename: string }>(
      "select tablename from pg_publication_tables where pubname = 'supabase_realtime'",
    )
    expect(rows).toEqual([])
  })
})

describe('mensagens por tabela', () => {
  it('payload mínimo: evento change, privado, broadcast, tópico trip:<uuid minúsculo>, só {table, op}', async () => {
    const { owner, trip } = await setup()
    await mutateAs(db, owner, "update public.trips set title = 'Novo título' where id = $1", [trip])

    const messages = await allMessages()
    expect(messages).toEqual([
      {
        topic: `trip:${trip}`,
        event: 'change',
        payload: { table: 'trips', op: 'UPDATE' },
        private: true,
        extension: 'broadcast',
      },
    ])
    expect(messages[0]?.topic).toMatch(/^trip:[0-9a-f-]{36}$/)
  })

  it('trips: UPDATE de campos visíveis avisa; só updated_at não; DELETE cascateia avisos', async () => {
    const { owner, trip } = await setup()
    await mutateAs(db, owner, 'update public.trips set budget_cents = 5000 where id = $1', [trip])
    await mutateAs(db, owner, "update public.trips set end_date = '2027-01-22' where id = $1", [
      trip,
    ])
    // Duas transações = dois avisos (o dedupe é por transação).
    expect(await changes(trip)).toEqual(['trips/UPDATE', 'trips/UPDATE'])

    await clearMessages()
    await db.query('update public.trips set updated_at = now() where id = $1', [trip])
    await mutateAs(db, owner, 'update public.trips set budget_cents = 5000 where id = $1', [trip])
    expect(await changes(trip)).toEqual([])

    await mutateAs(
      db,
      owner,
      "insert into public.trip_places (trip_id, name) values ($1, 'Museu')",
      [trip],
    )
    await clearMessages()
    await mutateAs(db, owner, 'delete from public.trips where id = $1', [trip])
    expect(await changes(trip)).toEqual([
      'trip_members/DELETE',
      'trip_places/DELETE',
      'trips/DELETE',
    ])
  })

  it('trip_members: entrar, mudar papel e sair avisam', async () => {
    const { owner, editor, outsider, trip } = await setup()
    await addMember(db, owner, trip, outsider, 'viewer')
    expect(await changes(trip)).toEqual(['trip_members/INSERT'])

    await clearMessages()
    await mutateAs(
      db,
      owner,
      "update public.trip_members set role = 'viewer' where trip_id = $1 and user_id = $2",
      [trip, editor],
    )
    expect(await changes(trip)).toEqual(['trip_members/UPDATE'])

    await clearMessages()
    await mutateAs(
      db,
      outsider,
      'delete from public.trip_members where trip_id = $1 and user_id = $2',
      [trip, outsider],
    )
    expect(await changes(trip)).toEqual(['trip_members/DELETE'])
  })

  it('trip_invites não avisa (só o owner pode saber dos convites)', async () => {
    const { owner, trip } = await setup()
    await createInvite(db, owner, trip, 'viewer')
    expect(await allMessages()).toEqual([])
  })

  it('trip_households: INSERT, UPDATE e DELETE', async () => {
    const { owner, trip } = await setup()
    const [household] = await queryAs<{ id: string }>(
      db,
      owner,
      "insert into public.trip_households (trip_id, name, kind) values ($1, 'Casal', 'couple') returning id",
      [trip],
    )
    await mutateAs(db, owner, "update public.trip_households set name = 'Casal A' where id = $1", [
      household?.id,
    ])
    await mutateAs(db, owner, 'delete from public.trip_households where id = $1', [household?.id])
    expect(await changes(trip)).toEqual([
      'trip_households/DELETE',
      'trip_households/INSERT',
      'trip_households/UPDATE',
    ])
  })

  it('expenses + expense_splits: criar, editar e apagar avisam o Financeiro', async () => {
    const { owner, editor, trip } = await setup()
    const [expense] = await createExpense(editor, trip, editor)
    expect(await changes(trip)).toEqual(['expense_splits/INSERT', 'expenses/INSERT'])

    await clearMessages()
    await queryAs(
      db,
      editor,
      `select public.update_expense($1, $2, 300, 'Jantar', 'alimentacao', '2027-01-12',
                                    'by_amount', $3::jsonb)`,
      [
        expense?.id,
        editor,
        JSON.stringify([
          { user_id: editor, amount_cents: 200 },
          { user_id: owner, amount_cents: 100 },
        ]),
      ],
    )
    expect(await changes(trip)).toEqual([
      'expense_splits/DELETE',
      'expense_splits/INSERT',
      'expenses/UPDATE',
    ])

    await clearMessages()
    await mutateAs(db, owner, 'delete from public.expenses where id = $1', [expense?.id])
    expect(await changes(trip)).toEqual(['expense_splits/DELETE', 'expenses/DELETE'])
  })

  it('settlements: INSERT e DELETE', async () => {
    const { owner, viewer, trip } = await setup()
    const [settlement] = await queryAs<{ id: string }>(
      db,
      viewer,
      `insert into public.settlements (trip_id, from_user_id, to_user_id, amount_cents, paid_at)
       values ($1, $2, $3, 100, '2027-01-21') returning id`,
      [trip, viewer, owner],
    )
    await mutateAs(db, owner, 'delete from public.settlements where id = $1', [settlement?.id])
    expect(await changes(trip)).toEqual(['settlements/DELETE', 'settlements/INSERT'])
  })

  it('trip_places: INSERT, UPDATE e DELETE; apagar lugar ligado a item avisa o Roteiro', async () => {
    const { owner, editor, trip } = await setup()
    const [place] = await queryAs<{ id: string }>(
      db,
      editor,
      "insert into public.trip_places (trip_id, name) values ($1, 'Café') returning id",
      [trip],
    )
    await mutateAs(db, editor, "update public.trip_places set notes = 'bom' where id = $1", [
      place?.id,
    ])
    expect(await changes(trip)).toEqual(['trip_places/INSERT', 'trip_places/UPDATE'])

    await mutateAs(
      db,
      owner,
      "insert into public.itinerary_items (trip_id, day, title, place_id) values ($1, '2027-01-12', 'Café', $2)",
      [trip, place?.id],
    )
    await clearMessages()
    await mutateAs(db, owner, 'delete from public.trip_places where id = $1', [place?.id])
    expect(await changes(trip)).toEqual(['itinerary_items/UPDATE', 'trip_places/DELETE'])
  })

  it('itinerary_items: INSERT, UPDATE e DELETE', async () => {
    const { editor, trip } = await setup()
    const item = await insertItem(editor, trip, 'Passeio')
    await mutateAs(
      db,
      editor,
      "update public.itinerary_items set title = 'Passeio 2' where id = $1",
      [item],
    )
    await mutateAs(db, editor, 'delete from public.itinerary_items where id = $1', [item])
    expect(await changes(trip)).toEqual([
      'itinerary_items/DELETE',
      'itinerary_items/INSERT',
      'itinerary_items/UPDATE',
    ])
  })

  it('journal_entries: viewer cria, edita e apaga a própria entrada', async () => {
    const { viewer, trip } = await setup()
    const [entry] = await queryAs<{ id: string }>(
      db,
      viewer,
      "insert into public.journal_entries (trip_id, day, body) values ($1, '2027-01-12', 'Dia 1') returning id",
      [trip],
    )
    await mutateAs(db, viewer, "update public.journal_entries set body = 'Dia 1!' where id = $1", [
      entry?.id,
    ])
    await mutateAs(db, viewer, 'delete from public.journal_entries where id = $1', [entry?.id])
    expect(await changes(trip)).toEqual([
      'journal_entries/DELETE',
      'journal_entries/INSERT',
      'journal_entries/UPDATE',
    ])
  })

  it('escrita recusada pela RLS não avisa; comando sem linhas não avisa', async () => {
    const { viewer, outsider, trip } = await setup()
    await expect(insertItem(viewer, trip, 'X')).rejects.toMatchObject(RLS_VIOLATION)
    await expect(insertItem(outsider, trip, 'X')).rejects.toMatchObject(RLS_VIOLATION)
    await mutateAs(
      db,
      outsider,
      "update public.itinerary_items set title = 'X' where trip_id = $1",
      [trip],
    )
    expect(await allMessages()).toEqual([])
  })
})

describe('volume', () => {
  it('reordenar um dia com 60 itens gera 1 mensagem', async () => {
    const { editor, trip } = await setup()
    await db.query(
      `insert into public.itinerary_items (trip_id, day, title, created_by)
       select $1, '2027-01-12', 'Item ' || g, $2 from generate_series(1, 60) g`,
      [trip, editor],
    )
    const { rows } = await db.query<{ id: string }>(
      "select id from public.itinerary_items where trip_id = $1 and day = '2027-01-12' order by position desc",
      [trip],
    )
    await clearMessages()
    await queryAs(db, editor, "select public.reorder_itinerary_day($1, '2027-01-12', $2)", [
      trip,
      rows.map((r) => r.id),
    ])
    expect(await allMessages()).toHaveLength(1)
    expect(await changes(trip)).toEqual(['itinerary_items/UPDATE'])
  })

  it('INSERT em massa (300 lugares num comando) gera 1 mensagem', async () => {
    const { owner, trip } = await setup()
    await mutateAs(
      db,
      owner,
      "insert into public.trip_places (trip_id, name) select $1, 'Lugar ' || g from generate_series(1, 300) g",
      [trip],
    )
    expect(await changes(trip)).toEqual(['trip_places/INSERT'])
  })

  it('mesma (tabela, op) em vários comandos da mesma transação sai uma vez', async () => {
    const { editor, trip } = await setup()
    await asUser(db, editor, async (tx) => {
      for (let i = 0; i < 5; i += 1) {
        await tx.query(
          "insert into public.itinerary_items (trip_id, day, title) values ($1, '2027-01-12', 'X')",
          [trip],
        )
      }
    })
    expect(await changes(trip)).toEqual(['itinerary_items/INSERT'])
  })

  it('um comando que toca duas viagens avisa cada uma no próprio tópico', async () => {
    const a = await setup()
    const b = await setup()
    await db.query("update public.trips set title = 'Renomeada' where id = any ($1::uuid[])", [
      [a.trip, b.trip],
    ])
    await db.query(
      "insert into public.trip_places (trip_id, name) values ($1, 'A'), ($2, 'B'), ($2, 'C')",
      [a.trip, b.trip],
    )
    expect(await changes(a.trip)).toEqual(['trip_places/INSERT', 'trips/UPDATE'])
    expect(await changes(b.trip)).toEqual(['trip_places/INSERT', 'trips/UPDATE'])
    expect(await allMessages()).toHaveLength(4)
  })
})

describe('autorização (RLS em realtime.messages)', () => {
  it('owner, editor e viewer recebem no tópico da viagem', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const topic = `trip:${trip}`
    await seedMessage(topic)
    for (const user of [owner, editor, viewer]) {
      expect(await visibleAs(user, topic)).toEqual([{ topic }])
    }
  })

  it('não membro e anon não recebem', async () => {
    const { outsider, trip } = await setup()
    const topic = `trip:${trip}`
    await seedMessage(topic)
    expect(await visibleAs(outsider, topic)).toEqual([])
    expect(await visibleAsAnon(topic)).toEqual([])
  })

  it('ex-membro deixa de receber', async () => {
    const { viewer, trip } = await setup()
    const topic = `trip:${trip}`
    await seedMessage(topic)
    expect(await visibleAs(viewer, topic)).toEqual([{ topic }])
    await mutateAs(
      db,
      viewer,
      'delete from public.trip_members where trip_id = $1 and user_id = $2',
      [trip, viewer],
    )
    expect(await visibleAs(viewer, topic)).toEqual([])
  })

  it('membro com o tópico da própria viagem não lê mensagens de outra', async () => {
    const mine = await setup()
    const other = await setup()
    await seedMessage(`trip:${mine.trip}`)
    await seedMessage(`trip:${other.trip}`)
    expect(await visibleAs(mine.owner, `trip:${mine.trip}`)).toEqual([
      { topic: `trip:${mine.trip}` },
    ])
    expect(await visibleAs(mine.owner, `trip:${other.trip}`)).toEqual([])
  })

  it('sem tópico, tópico em maiúsculas, sem prefixo ou presence: nada', async () => {
    const { owner, trip } = await setup()
    await seedMessage(`trip:${trip}`)
    await seedMessage(`trip:${trip.toUpperCase()}`)
    await seedMessage(trip)
    expect(await visibleAs(owner, '')).toEqual([])
    expect(await visibleAs(owner, `trip:${trip.toUpperCase()}`)).toEqual([])
    expect(await visibleAs(owner, trip)).toEqual([])

    await clearMessages()
    await seedMessage(`trip:${trip}`, 'presence')
    expect(await visibleAs(owner, `trip:${trip}`)).toEqual([])
  })

  it('clientes não enviam: INSERT direto recusado e realtime.send como usuário não grava', async () => {
    const { owner, trip } = await setup()
    const topic = `trip:${trip}`
    await expect(
      mutateAs(
        db,
        owner,
        "insert into realtime.messages (topic, extension, event, payload, private) values ($1, 'broadcast', 'change', '{}', true)",
        [topic],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)

    await queryAs(db, owner, "select realtime.send('{}'::jsonb, 'change', $1, true)", [topic])
    expect(await allMessages()).toEqual([])
  })
})

describe('guardas da migration (ambientes variados)', () => {
  const FILE = '20261201000001_realtime_broadcast.sql'

  it('sem o schema realtime: aplica sem política e as escritas seguem funcionando', async () => {
    const other = await createTestDb({ afterStub: 'drop schema realtime cascade' })
    try {
      const { rows } = await other.query<{ n: number }>(
        "select count(*)::int as n from pg_policies where schemaname = 'realtime'",
      )
      expect(rows).toEqual([{ n: 0 }])
      const owner = await signUp(other, 'owner')
      const trip = await createTrip(other, owner)
      await expect(
        mutateAs(other, owner, "update public.trips set title = 'Sem realtime' where id = $1", [
          trip,
        ]),
      ).resolves.toBe(1)
    } finally {
      await other.close()
    }
  }, 60_000)

  it('realtime.messages sem realtime.topic(): a migration falha', async () => {
    await expect(createTestDb({ afterStub: 'drop function realtime.topic()' })).rejects.toThrow(
      new RegExp(`${FILE}: realtime_topic_missing`),
    )
  }, 60_000)

  it('política com o mesmo nome já existente: a migration falha', async () => {
    await expect(
      createTestDb({
        beforeMigration: {
          [FILE]: `create policy "tripbook: trip members receive trip broadcasts"
                   on realtime.messages for select to authenticated using (false)`,
        },
      }),
    ).rejects.toThrow(new RegExp(`${FILE}: realtime_policy_already_exists`))
  }, 60_000)

  it.each([
    ['SELECT para authenticated', 'for select to authenticated using (true)'],
    ['ALL para anon', 'for all to anon using (true)'],
    ['SELECT para public (padrão)', 'for select using (true)'],
  ])(
    'outra política permissiva de leitura (%s): a migration falha',
    async (_label, body) => {
      await expect(
        createTestDb({
          beforeMigration: {
            [FILE]: `create policy "aberta" on realtime.messages ${body}`,
          },
        }),
      ).rejects.toThrow(new RegExp(`${FILE}: realtime_permissive_select_policy_exists`))
    },
    60_000,
  )

  it('políticas que não abrem leitura (restritiva, INSERT, outro papel) não bloqueiam', async () => {
    const other = await createTestDb({
      beforeMigration: {
        [FILE]: `
          create policy "restritiva" on realtime.messages as restrictive
            for select to authenticated using (true);
          create policy "insert" on realtime.messages for insert to authenticated
            with check (false);
          create policy "servico" on realtime.messages for select to service_role using (true);
        `,
      },
    })
    try {
      const { rows } = await other.query<{ policyname: string }>(
        "select policyname from pg_policies where schemaname = 'realtime' order by policyname",
      )
      expect(rows.map((r) => r.policyname)).toEqual([
        'insert',
        'restritiva',
        'servico',
        'tripbook: trip members receive trip broadcasts',
      ])
    } finally {
      await other.close()
    }
  }, 60_000)
})
