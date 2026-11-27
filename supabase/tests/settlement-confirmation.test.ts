// @vitest-environment node
/**
 * Confirmação de acerto (migration 20261202000001_settlement_confirmation.sql):
 * backfill, confirmed_* definido pelo servidor no INSERT, RPC confirm_settlement, "não
 * recebi" (DELETE) e aviso Realtime.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  addMember,
  asAnon,
  createTestDb,
  createTrip,
  mutateAs,
  queryAs,
  signUp,
} from './harness.ts'

const MIGRATION = '20261202000001_settlement_confirmation.sql'
const PERMISSION_DENIED = { code: '42501', message: expect.stringMatching(/permission denied/) }
const err = (code: string, message: string) => ({ code, message })
const NOT_FOUND = err('P0001', 'settlement_not_found')
const NOT_RECIPIENT = err('42501', 'not_settlement_recipient')
const ALREADY = err('P0001', 'settlement_already_confirmed')

// Dados criados ANTES da migration (como superuser) para testar o backfill.
const LEGACY = {
  owner: '00000000-0000-4000-8000-00000000a001',
  friend: '00000000-0000-4000-8000-00000000a002',
  viewer: '00000000-0000-4000-8000-00000000a003',
  trip: '00000000-0000-4000-8000-00000000b001',
  byOwner: '00000000-0000-4000-8000-00000000c001',
  byFriend: '00000000-0000-4000-8000-00000000c002',
  /** viewer pagou o owner, registrado pelo viewer. */
  byViewer: '00000000-0000-4000-8000-00000000c003',
  /** owner pagou o viewer, registrado pelo owner. */
  toViewer: '00000000-0000-4000-8000-00000000c004',
}

const LEGACY_SQL = /* sql */ `
  insert into auth.users (id, email) values
    ('${LEGACY.owner}', 'legacy-owner@example.test'),
    ('${LEGACY.friend}', 'legacy-friend@example.test'),
    ('${LEGACY.viewer}', 'legacy-viewer@example.test');
  insert into public.trips (id, title, destination, start_date, end_date, created_by)
  values ('${LEGACY.trip}', 'Antiga', 'Porto', '2027-01-10', '2027-01-20', '${LEGACY.owner}');
  insert into public.trip_members (trip_id, user_id, role)
  values ('${LEGACY.trip}', '${LEGACY.friend}', 'editor'),
         ('${LEGACY.trip}', '${LEGACY.viewer}', 'viewer');
  insert into public.settlements
    (id, trip_id, from_user_id, to_user_id, amount_cents, paid_at, created_by, created_at)
  values
    ('${LEGACY.byOwner}', '${LEGACY.trip}', '${LEGACY.owner}', '${LEGACY.friend}', 1500,
     '2027-01-15', '${LEGACY.owner}', '2027-01-15 10:00:00+00'),
    ('${LEGACY.byFriend}', '${LEGACY.trip}', '${LEGACY.owner}', '${LEGACY.friend}', 700,
     '2027-01-16', '${LEGACY.friend}', '2027-01-16 11:00:00+00'),
    ('${LEGACY.byViewer}', '${LEGACY.trip}', '${LEGACY.viewer}', '${LEGACY.owner}', 300,
     '2027-01-17', '${LEGACY.viewer}', '2027-01-17 12:00:00+00'),
    ('${LEGACY.toViewer}', '${LEGACY.trip}', '${LEGACY.owner}', '${LEGACY.viewer}', 400,
     '2027-01-18', '${LEGACY.owner}', '2027-01-18 13:00:00+00');
`

let db: PGlite

beforeAll(async () => {
  db = await createTestDb({ beforeMigration: { [MIGRATION]: LEGACY_SQL } })
}, 60_000)

afterAll(async () => {
  await db.close()
})

beforeEach(async () => {
  await db.query('delete from realtime.messages')
})

async function superSelect<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows
}

/** Viagem com owner, editor, viewer e recebedor (viewer); outsider fora dela. */
async function setup() {
  const owner = await signUp(db, 'owner')
  const editor = await signUp(db, 'editor')
  const viewer = await signUp(db, 'viewer')
  const receiver = await signUp(db, 'receiver')
  const outsider = await signUp(db, 'outsider')
  const trip = await createTrip(db, owner)
  await addMember(db, owner, trip, editor, 'editor')
  await addMember(db, owner, trip, viewer, 'viewer')
  await addMember(db, owner, trip, receiver, 'viewer')
  return { owner, editor, viewer, receiver, outsider, trip }
}

async function insertSettlement(actor: string, trip: string, from: string, to: string) {
  const [row] = await queryAs<{ id: string }>(
    db,
    actor,
    `insert into public.settlements (trip_id, from_user_id, to_user_id, amount_cents, paid_at)
     values ($1, $2, $3, 1000, '2027-01-15') returning id`,
    [trip, from, to],
  )
  if (row === undefined) throw new Error('acerto não criado')
  return row.id
}

function confirmation(id: string) {
  return superSelect<{ confirmed_by: string | null; has_at: boolean }>(
    `select confirmed_by, confirmed_at is not null as has_at from public.settlements where id = $1`,
    [id],
  )
}

function confirm(actor: string, id: string) {
  return queryAs(db, actor, 'select public.confirm_settlement($1)', [id])
}

/** Remove a linha de trip_members ignorando triggers e FKs (simula recebedor que saiu). */
async function forceRemoveMember(trip: string, user: string) {
  await db.transaction(async (tx) => {
    await tx.exec('set local session_replication_role = replica')
    await tx.query('delete from public.trip_members where trip_id = $1 and user_id = $2', [
      trip,
      user,
    ])
  })
}

describe('estrutura', () => {
  it('CHECK exige confirmed_at e confirmed_by juntos', async () => {
    const { owner, receiver, trip } = await setup()
    const id = await insertSettlement(owner, trip, owner, receiver)
    await expect(
      db.query('update public.settlements set confirmed_at = now() where id = $1', [id]),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      db.query('update public.settlements set confirmed_by = $2 where id = $1', [id, receiver]),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('confirm_settlement: SECURITY DEFINER, search_path vazio, EXECUTE só para authenticated', async () => {
    const rows = await superSelect(
      `select p.prosecdef as definer,
              p.provolatile as volatility,
              'search_path=""' = any (coalesce(p.proconfig, '{}')) as empty_path,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
              exists (select 1 from aclexplode(p.proacl) a
                      where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_role
         from pg_proc p where p.oid = 'public.confirm_settlement(uuid)'::regprocedure`,
    )
    expect(rows).toEqual([
      {
        definer: true,
        volatility: 'v',
        empty_path: true,
        anon: false,
        authenticated: true,
        public_role: false,
      },
    ])
  })

  it('trigger de confirmação não é executável pela API', async () => {
    const rows = await superSelect(
      `select has_function_privilege('authenticated', p.oid, 'execute') as auth,
              has_function_privilege('anon', p.oid, 'execute') as anon
         from pg_proc p where p.oid = 'public.settlements_set_confirmation()'::regprocedure`,
    )
    expect(rows).toEqual([{ auth: false, anon: false }])
  })

  it('cliente não tem INSERT nem UPDATE em confirmed_*', async () => {
    const rows = await superSelect(
      `select c,
              has_column_privilege('authenticated', 'public.settlements', c, 'INSERT') as ins,
              has_column_privilege('authenticated', 'public.settlements', c, 'UPDATE') as upd,
              has_column_privilege('authenticated', 'public.settlements', c, 'SELECT') as sel,
              has_column_privilege('anon', 'public.settlements', c, 'INSERT') as anon_ins
         from unnest(array['confirmed_at', 'confirmed_by']) c order by c`,
    )
    expect(rows).toEqual([
      { c: 'confirmed_at', ins: false, upd: false, sel: true, anon_ins: false },
      { c: 'confirmed_by', ins: false, upd: false, sel: true, anon_ins: false },
    ])
  })
})

describe('backfill', () => {
  it('acertos existentes ficam confirmados pelo recebedor em created_at', async () => {
    const rows = await superSelect(
      `select id, confirmed_by, confirmed_at = created_at as at_created
         from public.settlements where trip_id = $1 order by id`,
      [LEGACY.trip],
    )
    expect(rows).toEqual([
      { id: LEGACY.byOwner, confirmed_by: LEGACY.friend, at_created: true },
      { id: LEGACY.byFriend, confirmed_by: LEGACY.friend, at_created: true },
      { id: LEGACY.byViewer, confirmed_by: LEGACY.owner, at_created: true },
      { id: LEGACY.toViewer, confirmed_by: LEGACY.viewer, at_created: true },
    ])
  })

  it('acerto do backfill não pode ser confirmado de novo', async () => {
    await expect(confirm(LEGACY.friend, LEGACY.byOwner)).rejects.toMatchObject(ALREADY)
  })
})

describe('INSERT', () => {
  it('registrado pelo recebedor nasce confirmado por ele', async () => {
    // Pela RLS, só owner/editor registram pagamento feito por outra pessoa: o recebedor aqui é
    // o owner ou o editor registrando "o viewer me pagou".
    const { owner, editor, viewer, trip } = await setup()
    const toOwner = await insertSettlement(owner, trip, viewer, owner)
    const toEditor = await insertSettlement(editor, trip, viewer, editor)
    expect(await confirmation(toOwner)).toEqual([{ confirmed_by: owner, has_at: true }])
    expect(await confirmation(toEditor)).toEqual([{ confirmed_by: editor, has_at: true }])
  })

  it('registrado pelo pagador ou por editor nasce pendente', async () => {
    const { owner, editor, viewer, receiver, trip } = await setup()
    const byPayer = await insertSettlement(viewer, trip, viewer, receiver)
    const byEditor = await insertSettlement(editor, trip, owner, receiver)
    const byOwner = await insertSettlement(owner, trip, editor, receiver)
    for (const id of [byPayer, byEditor, byOwner]) {
      expect(await confirmation(id)).toEqual([{ confirmed_by: null, has_at: false }])
    }
  })

  it('cliente tentando forjar confirmed_* recebe permission denied', async () => {
    const { viewer, receiver, trip } = await setup()
    await expect(
      mutateAs(
        db,
        viewer,
        `insert into public.settlements
           (trip_id, from_user_id, to_user_id, amount_cents, paid_at, confirmed_at, confirmed_by)
         values ($1, $2, $3, 100, '2027-01-15', now(), $3)`,
        [trip, viewer, receiver],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    const id = await insertSettlement(viewer, trip, viewer, receiver)
    await expect(
      mutateAs(
        db,
        viewer,
        'update public.settlements set confirmed_at = now(), confirmed_by = $2 where id = $1',
        [id, receiver],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    await expect(
      mutateAs(
        db,
        receiver,
        'update public.settlements set confirmed_at = now(), confirmed_by = $2 where id = $1',
        [id, receiver],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    expect(await confirmation(id)).toEqual([{ confirmed_by: null, has_at: false }])
  })

  it('trigger ignora confirmed_* mesmo vindo do servidor', async () => {
    const { owner, viewer, receiver, trip } = await setup()
    const [row] = await superSelect<{ id: string }>(
      `insert into public.settlements
         (trip_id, from_user_id, to_user_id, amount_cents, paid_at, created_by, confirmed_at, confirmed_by)
       values ($1, $2, $3, 100, '2027-01-15', $4, now(), $3) returning id`,
      [trip, viewer, receiver, owner],
    )
    expect(await confirmation(row?.id ?? '')).toEqual([{ confirmed_by: null, has_at: false }])
  })
})

describe('confirm_settlement', () => {
  it('recebedor (viewer) confirma o próprio acerto pendente', async () => {
    const { viewer, receiver, trip } = await setup()
    const id = await insertSettlement(viewer, trip, viewer, receiver)
    await expect(confirm(receiver, id)).resolves.toHaveLength(1)
    expect(await confirmation(id)).toEqual([{ confirmed_by: receiver, has_at: true }])
  })

  it('dupla confirmação é recusada', async () => {
    const { viewer, receiver, trip } = await setup()
    const id = await insertSettlement(viewer, trip, viewer, receiver)
    await confirm(receiver, id)
    await expect(confirm(receiver, id)).rejects.toMatchObject(ALREADY)
  })

  it('terceiros membros (pagador, editor, owner com recebedor ainda membro) são recusados', async () => {
    const { owner, editor, viewer, receiver, trip } = await setup()
    const id = await insertSettlement(viewer, trip, viewer, receiver)
    for (const actor of [viewer, editor, owner]) {
      await expect(confirm(actor, id)).rejects.toMatchObject(NOT_RECIPIENT)
    }
    expect(await confirmation(id)).toEqual([{ confirmed_by: null, has_at: false }])
  })

  it('não membro, id inexistente e anon não descobrem nada', async () => {
    const { viewer, receiver, outsider, trip } = await setup()
    const id = await insertSettlement(viewer, trip, viewer, receiver)
    await expect(confirm(outsider, id)).rejects.toMatchObject(NOT_FOUND)
    await expect(
      queryAs(db, receiver, 'select public.confirm_settlement(gen_random_uuid())'),
    ).rejects.toMatchObject(NOT_FOUND)
    await expect(
      asAnon(db, (tx) => tx.query('select public.confirm_settlement($1)', [id])),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    expect(await confirmation(id)).toEqual([{ confirmed_by: null, has_at: false }])
  })

  it('sem sessão (authenticated sem sub) recebe not_authenticated', async () => {
    const { viewer, receiver, trip } = await setup()
    const id = await insertSettlement(viewer, trip, viewer, receiver)
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role authenticated')
        await tx.query('select public.confirm_settlement($1)', [id])
      }),
    ).rejects.toMatchObject(err('42501', 'not_authenticated'))
  })

  it('recebedor que saiu: owner confirma; editor e o ex-membro não', async () => {
    const { owner, editor, viewer, receiver, trip } = await setup()
    const id = await insertSettlement(viewer, trip, viewer, receiver)
    await forceRemoveMember(trip, receiver)
    await expect(confirm(receiver, id)).rejects.toMatchObject(NOT_FOUND)
    await expect(confirm(editor, id)).rejects.toMatchObject(NOT_RECIPIENT)
    await expect(confirm(viewer, id)).rejects.toMatchObject(NOT_RECIPIENT)
    await expect(confirm(owner, id)).resolves.toHaveLength(1)
    expect(await confirmation(id)).toEqual([{ confirmed_by: owner, has_at: true }])
    await expect(confirm(owner, id)).rejects.toMatchObject(ALREADY)
  })

  it('recebedor que saiu: owner não confirma o próprio pagamento', async () => {
    const { owner, receiver, trip } = await setup()
    // Owner registra que ELE pagou o recebedor; depois o recebedor sai.
    const id = await insertSettlement(owner, trip, owner, receiver)
    expect(await confirmation(id)).toEqual([{ confirmed_by: null, has_at: false }])
    await forceRemoveMember(trip, receiver)
    await expect(confirm(owner, id)).rejects.toMatchObject(NOT_RECIPIENT)
    expect(await confirmation(id)).toEqual([{ confirmed_by: null, has_at: false }])
  })

  it('pendentes contam no limite de acertos por viagem', async () => {
    const src = (
      await superSelect<{ src: string }>(
        "select prosrc as src from pg_proc where oid = 'public.settlements_enforce_limits()'::regprocedure",
      )
    )[0]?.src
    // O limite conta todas as linhas da viagem, sem filtrar por confirmed_at.
    expect(src).toMatch(/count\(\*\) from public\.settlements s where s\.trip_id = new\.trip_id\)/)
    expect(src).not.toMatch(/confirmed_at/)
  })
})

describe('"não recebi" (DELETE) e confirmação definitiva', () => {
  const del = 'delete from public.settlements where id = $1'

  it('terceiro viewer não apaga; recebedor apaga pendente, não confirmado', async () => {
    const { owner, viewer, receiver, trip } = await setup()
    const third = await signUp(db, 'third')
    await addMember(db, owner, trip, third, 'viewer')
    const pending = await insertSettlement(viewer, trip, viewer, receiver)
    const confirmed = await insertSettlement(viewer, trip, viewer, receiver)
    await confirm(receiver, confirmed)
    expect(await mutateAs(db, third, del, [pending])).toBe(0)
    expect(await mutateAs(db, receiver, del, [confirmed])).toBe(0)
    expect(await mutateAs(db, receiver, del, [pending])).toBe(1)
    expect(await confirmation(confirmed)).toHaveLength(1)
  })

  it('criador (viewer pagador) apaga pendente, não confirmado', async () => {
    const { viewer, receiver, trip } = await setup()
    const pending = await insertSettlement(viewer, trip, viewer, receiver)
    const confirmed = await insertSettlement(viewer, trip, viewer, receiver)
    await confirm(receiver, confirmed)
    expect(await mutateAs(db, viewer, del, [confirmed])).toBe(0)
    expect(await mutateAs(db, viewer, del, [pending])).toBe(1)
  })

  it('criador editor que é recebedor: nasce confirmado e continua apagando (owner/editor)', async () => {
    const { editor, viewer, trip } = await setup()
    const id = await insertSettlement(editor, trip, viewer, editor)
    expect(await confirmation(id)).toEqual([{ confirmed_by: editor, has_at: true }])
    expect(await mutateAs(db, editor, del, [id])).toBe(1)
  })

  it('owner e editor apagam pendente e confirmado', async () => {
    const { owner, editor, viewer, receiver, trip } = await setup()
    const ids: string[] = []
    for (let i = 0; i < 4; i += 1) ids.push(await insertSettlement(viewer, trip, viewer, receiver))
    await confirm(receiver, ids[1] ?? '')
    await confirm(receiver, ids[3] ?? '')
    expect(await mutateAs(db, owner, del, [ids[0]])).toBe(1)
    expect(await mutateAs(db, owner, del, [ids[1]])).toBe(1)
    expect(await mutateAs(db, editor, del, [ids[2]])).toBe(1)
    expect(await mutateAs(db, editor, del, [ids[3]])).toBe(1)
  })

  it('acertos antigos (confirmados no backfill): recebedor e criador viewer não apagam; owner apaga', async () => {
    expect(await mutateAs(db, LEGACY.viewer, del, [LEGACY.toViewer])).toBe(0)
    expect(await mutateAs(db, LEGACY.viewer, del, [LEGACY.byViewer])).toBe(0)
    expect(await mutateAs(db, LEGACY.owner, del, [LEGACY.byViewer])).toBe(1)
    expect(await mutateAs(db, LEGACY.friend, del, [LEGACY.toViewer])).toBe(1)
  })

  it('recebedor que saiu não apaga; owner apaga', async () => {
    const { owner, viewer, receiver, trip } = await setup()
    const id = await insertSettlement(viewer, trip, viewer, receiver)
    await forceRemoveMember(trip, receiver)
    expect(await mutateAs(db, receiver, del, [id])).toBe(0)
    expect(await mutateAs(db, owner, del, [id])).toBe(1)
  })
})

describe('Realtime', () => {
  it('confirmar avisa settlements/UPDATE no tópico da viagem', async () => {
    const { viewer, receiver, trip } = await setup()
    const id = await insertSettlement(viewer, trip, viewer, receiver)
    await db.query('delete from realtime.messages')
    await confirm(receiver, id)
    const rows = await superSelect<{ topic: string; event: string; payload: unknown }>(
      'select topic, event, payload from realtime.messages',
    )
    expect(rows).toEqual([
      { topic: `trip:${trip}`, event: 'change', payload: { table: 'settlements', op: 'UPDATE' } },
    ])
  })

  it('confirmação recusada não avisa', async () => {
    const { viewer, receiver, trip } = await setup()
    const id = await insertSettlement(viewer, trip, viewer, receiver)
    await db.query('delete from realtime.messages')
    await expect(confirm(viewer, id)).rejects.toMatchObject(NOT_RECIPIENT)
    expect(await superSelect('select 1 from realtime.messages')).toEqual([])
  })
})
