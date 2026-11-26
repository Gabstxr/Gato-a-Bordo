// @vitest-environment node
/**
 * Endurecimento de segurança (migration 20261130000001_security_hardening.sql): limites de
 * despesas, acertos, viagens, núcleos e capas; moeda travada com movimentação financeira;
 * escopo por viagem no guard de núcleo com conta conjunta; nome padrão sem e-mail; avatar_url
 * sem escrita pela API.
 *
 * As cargas em massa (N-1 linhas) entram como superuser, que passa pelos mesmos triggers sem
 * sessão; a linha que completa o teto e a que passa dele entram pelo caminho real (RPC/RLS).
 * Concorrência real (duas conexões) não é coberta: o PGlite tem uma conexão só.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addMember, createTestDb, createTrip, mutateAs, queryAs, signUp } from './harness.ts'

const RLS_VIOLATION = { code: '42501', message: expect.stringMatching(/row-level security/) }
const PERMISSION_DENIED = { code: '42501', message: expect.stringMatching(/permission denied/) }
const err = (code: string, message: string) => ({ code, message })
const NOT_EDITOR = err('42501', 'not_trip_editor')
const TOO_MANY_EXPENSES = err('P0001', 'too_many_expenses')
const TOO_MANY_SETTLEMENTS = err('P0001', 'too_many_settlements')
const TOO_MANY_SETTLEMENTS_BY_USER = err('P0001', 'too_many_settlements_by_user')
const CURRENCY_LOCKED = err('P0001', 'currency_locked')
const TOO_MANY_TRIPS = err('P0001', 'too_many_trips')
const TOO_MANY_HOUSEHOLDS = err('P0001', 'too_many_households')
const TOO_MANY_COVERS = err('P0001', 'too_many_cover_uploads')
const HOUSEHOLD_HAS_JOINT = err('P0001', 'household_has_joint_expenses')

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

async function count(sql: string, params: unknown[]): Promise<number> {
  const [row] = await superSelect<{ n: number }>(`select count(*)::int as n ${sql}`, params)
  return row?.n ?? -1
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
  return { owner, editor, viewer, outsider, trip }
}

function createExpense(actor: string, trip: string, paidBy: string, householdId?: string) {
  return queryAs<{ id: string }>(
    db,
    actor,
    `select public.create_expense($1, $2, 100, 'Jantar', 'alimentacao', '2027-01-12',
                                  'by_amount', $3::jsonb, $4) as id`,
    [trip, paidBy, JSON.stringify([{ user_id: paidBy, amount_cents: 100 }]), householdId ?? null],
  )
}

/** n despesas de 1 parte cada, como superuser (passa pelo trigger sem sessão). */
function bulkExpenses(trip: string, paidBy: string, n: number) {
  return db.query(
    `with e as (
       insert into public.expenses (trip_id, paid_by, amount_cents, description, category,
                                    spent_on, split_mode)
       select $1, $2, 100, 'Despesa ' || g, 'outros', '2027-01-12', 'by_amount'
       from generate_series(1, $3) g
       returning id
     )
     insert into public.expense_splits (expense_id, trip_id, user_id, amount_cents)
     select e.id, $1, $2, 100 from e`,
    [trip, paidBy, n],
  )
}

function insertSettlement(actor: string, trip: string, from: string, to: string) {
  return mutateAs(
    db,
    actor,
    `insert into public.settlements (trip_id, from_user_id, to_user_id, amount_cents, paid_at)
     values ($1, $2, $3, 100, '2027-01-21')`,
    [trip, from, to],
  )
}

function bulkSettlements(
  trip: string,
  from: string,
  to: string,
  createdBy: string | null,
  n: number,
) {
  return db.query(
    `insert into public.settlements (trip_id, from_user_id, to_user_id, amount_cents, paid_at,
                                     created_by)
     select $1, $2, $3, 100, '2027-01-21', $4 from generate_series(1, $5)`,
    [trip, from, to, createdBy, n],
  )
}

describe('expenses: até 1000 por viagem', () => {
  it('a 1001ª despesa dá too_many_expenses (RPC e superuser); viewer e não membro não descobrem', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    await bulkExpenses(trip, owner, 999)

    await createExpense(editor, trip, editor)
    expect(await count('from public.expenses where trip_id = $1', [trip])).toBe(1000)

    await expect(createExpense(owner, trip, owner)).rejects.toMatchObject(TOO_MANY_EXPENSES)
    await expect(bulkExpenses(trip, owner, 1)).rejects.toMatchObject(TOO_MANY_EXPENSES)
    // Viewer e não membro continuam recebendo o erro de permissão, não o de limite.
    await expect(createExpense(viewer, trip, viewer)).rejects.toMatchObject(NOT_EDITOR)
    await expect(createExpense(outsider, trip, owner)).rejects.toMatchObject(NOT_EDITOR)
    expect(await count('from public.expenses where trip_id = $1', [trip])).toBe(1000)

    // Outra viagem não é afetada.
    const other = await createTrip(db, owner)
    await expect(createExpense(owner, other, owner)).resolves.toHaveLength(1)

    // Apagar libera espaço.
    const [first] = await superSelect<{ id: string }>(
      'select id from public.expenses where trip_id = $1 limit 1',
      [trip],
    )
    expect(
      await mutateAs(db, owner, 'delete from public.expenses where id = $1', [first?.id]),
    ).toBe(1)
    await expect(createExpense(owner, trip, owner)).resolves.toHaveLength(1)
  })

  it('update_expense não conta como nova despesa com a viagem cheia', async () => {
    const { owner, trip } = await setup()
    await bulkExpenses(trip, owner, 999)
    const [created] = await createExpense(owner, trip, owner)
    await expect(
      queryAs(
        db,
        owner,
        `select public.update_expense($1, $2, 200, 'Editada', 'outros', '2027-01-12',
                                      'by_amount', $3::jsonb)`,
        [created?.id, owner, JSON.stringify([{ user_id: owner, amount_cents: 200 }])],
      ),
    ).resolves.toHaveLength(1)
  })
})

describe('settlements: até 1000 por viagem e 200 por quem registra', () => {
  it('o 201º acerto do mesmo autor dá too_many_settlements_by_user; outros autores seguem', async () => {
    const { owner, editor, viewer, trip } = await setup()
    await bulkSettlements(trip, viewer, owner, viewer, 199)

    expect(await insertSettlement(viewer, trip, viewer, owner)).toBe(1)
    await expect(insertSettlement(viewer, trip, viewer, owner)).rejects.toMatchObject(
      TOO_MANY_SETTLEMENTS_BY_USER,
    )
    // Outro autor na mesma viagem não é afetado.
    expect(await insertSettlement(editor, trip, viewer, owner)).toBe(1)
    // O mesmo autor em outra viagem também não.
    const other = await createTrip(db, owner)
    await addMember(db, owner, other, viewer, 'viewer')
    expect(await insertSettlement(viewer, other, viewer, owner)).toBe(1)

    // Viewer registrando pagamento de outra pessoa: RLS, não o erro de limite.
    await expect(insertSettlement(viewer, trip, editor, owner)).rejects.toMatchObject(RLS_VIOLATION)

    // Apagar um acerto próprio libera espaço.
    const [mine] = await superSelect<{ id: string }>(
      'select id from public.settlements where trip_id = $1 and created_by = $2 limit 1',
      [trip, viewer],
    )
    expect(
      await mutateAs(db, viewer, 'delete from public.settlements where id = $1', [mine?.id]),
    ).toBe(1)
    expect(await insertSettlement(viewer, trip, viewer, owner)).toBe(1)
  })

  it('o 1001º acerto da viagem dá too_many_settlements; não membro e viewer sem permissão não descobrem', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    await bulkSettlements(trip, editor, owner, null, 999)
    expect(await insertSettlement(owner, trip, editor, owner)).toBe(1)
    expect(await count('from public.settlements where trip_id = $1', [trip])).toBe(1000)

    await expect(insertSettlement(owner, trip, editor, owner)).rejects.toMatchObject(
      TOO_MANY_SETTLEMENTS,
    )
    await expect(insertSettlement(editor, trip, editor, owner)).rejects.toMatchObject(
      TOO_MANY_SETTLEMENTS,
    )
    // Viewer pode registrar o próprio pagamento, então recebe o erro de limite.
    await expect(insertSettlement(viewer, trip, viewer, owner)).rejects.toMatchObject(
      TOO_MANY_SETTLEMENTS,
    )
    await expect(bulkSettlements(trip, editor, owner, null, 1)).rejects.toMatchObject(
      TOO_MANY_SETTLEMENTS,
    )
    // Sem permissão: só RLS.
    await expect(insertSettlement(viewer, trip, editor, owner)).rejects.toMatchObject(RLS_VIOLATION)
    await expect(insertSettlement(outsider, trip, outsider, owner)).rejects.toMatchObject(
      RLS_VIOLATION,
    )
    expect(await count('from public.settlements where trip_id = $1', [trip])).toBe(1000)
  })
})

describe('trips.currency travada com movimentação financeira', () => {
  const setCurrency = (actor: string, trip: string, currency: string) =>
    mutateAs(db, actor, 'update public.trips set currency = $1 where id = $2', [currency, trip])

  it('sem despesa nem acerto, owner e editor trocam a moeda', async () => {
    const { owner, editor, trip } = await setup()
    expect(await setCurrency(owner, trip, 'EUR')).toBe(1)
    expect(await setCurrency(editor, trip, 'USD')).toBe(1)
  })

  it('com despesa: currency_locked (API e superuser); mesma moeda e outros campos seguem editáveis', async () => {
    const { owner, editor, trip } = await setup()
    const [expense] = await createExpense(owner, trip, owner)

    await expect(setCurrency(owner, trip, 'EUR')).rejects.toMatchObject(CURRENCY_LOCKED)
    await expect(setCurrency(editor, trip, 'EUR')).rejects.toMatchObject(CURRENCY_LOCKED)
    await expect(
      db.query("update public.trips set currency = 'EUR' where id = $1", [trip]),
    ).rejects.toMatchObject(CURRENCY_LOCKED)

    // O formulário de edição reenvia a moeda atual: não é troca.
    expect(
      await mutateAs(
        db,
        owner,
        "update public.trips set title = 'Novo título', currency = 'BRL' where id = $1",
        [trip],
      ),
    ).toBe(1)

    // Apagar a despesa destrava.
    await mutateAs(db, owner, 'delete from public.expenses where id = $1', [expense?.id])
    expect(await setCurrency(owner, trip, 'EUR')).toBe(1)
  })

  it('com acerto (sem despesa): currency_locked', async () => {
    const { owner, viewer, trip } = await setup()
    await insertSettlement(viewer, trip, viewer, owner)
    await expect(setCurrency(owner, trip, 'EUR')).rejects.toMatchObject(CURRENCY_LOCKED)
  })

  it('viewer e não membro não descobrem nada: 0 linhas, sem erro', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    await createExpense(owner, trip, owner)
    expect(await setCurrency(viewer, trip, 'EUR')).toBe(0)
    expect(await setCurrency(outsider, trip, 'EUR')).toBe(0)
    expect(await superSelect('select currency from public.trips where id = $1', [trip])).toEqual([
      { currency: 'BRL' },
    ])
  })
})

describe('trips: até 200 criadas por usuário', () => {
  it('a 201ª viagem dá too_many_trips (API e superuser); outro usuário não é afetado', async () => {
    const user = await signUp(db, 'muitas-viagens')
    const other = await signUp(db, 'outro')
    await db.query(
      `insert into public.trips (title, destination, start_date, end_date, created_by)
       select 'Viagem ' || g, 'Lisboa', '2027-01-10', '2027-01-20', $1
       from generate_series(1, 199) g`,
      [user],
    )

    const last = await createTrip(db, user)
    expect(await count('from public.trips where created_by = $1', [user])).toBe(200)
    await expect(createTrip(db, user)).rejects.toMatchObject(TOO_MANY_TRIPS)
    await expect(
      db.query(
        `insert into public.trips (title, destination, start_date, end_date, created_by)
         values ('Excesso', 'Lisboa', '2027-01-10', '2027-01-20', $1)`,
        [user],
      ),
    ).rejects.toMatchObject(TOO_MANY_TRIPS)

    await expect(createTrip(db, other)).resolves.toEqual(expect.any(String))

    // Apagar uma viagem libera espaço.
    expect(await mutateAs(db, user, 'delete from public.trips where id = $1', [last])).toBe(1)
    await expect(createTrip(db, user)).resolves.toEqual(expect.any(String))
  })

  it('created_by de outra pessoa continua recusado pela RLS (o limite não opina)', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    await expect(
      mutateAs(
        db,
        a,
        `insert into public.trips (title, destination, start_date, end_date, created_by)
         values ('Alheia', 'Lisboa', '2027-01-10', '2027-01-20', $1)`,
        [b],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
  })
})

describe('trip_households: até 50 por viagem', () => {
  const createHousehold = (actor: string, trip: string, name: string) =>
    mutateAs(
      db,
      actor,
      "insert into public.trip_households (trip_id, name, kind) values ($1, $2, 'family')",
      [trip, name],
    )

  it('o 51º núcleo dá too_many_households; viewer e não membro recebem só RLS', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    await db.query(
      `insert into public.trip_households (trip_id, name, kind)
       select $1, 'Núcleo ' || g, 'family' from generate_series(1, 49) g`,
      [trip],
    )

    expect(await createHousehold(editor, trip, 'Quinquagésimo')).toBe(1)
    await expect(createHousehold(owner, trip, 'Excesso')).rejects.toMatchObject(TOO_MANY_HOUSEHOLDS)
    await expect(
      db.query(
        "insert into public.trip_households (trip_id, name, kind) values ($1, 'Excesso', 'couple')",
        [trip],
      ),
    ).rejects.toMatchObject(TOO_MANY_HOUSEHOLDS)
    await expect(createHousehold(viewer, trip, 'Viewer')).rejects.toMatchObject(RLS_VIOLATION)
    await expect(createHousehold(outsider, trip, 'Intruso')).rejects.toMatchObject(RLS_VIOLATION)

    const other = await createTrip(db, owner)
    expect(await createHousehold(owner, other, 'Outra viagem')).toBe(1)
  })
})

describe('trip-covers: até 20 objetos por pasta de viagem', () => {
  const BUCKET = 'trip-covers'
  const upload = (actor: string, name: string) =>
    mutateAs(
      db,
      actor,
      'insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)',
      [BUCKET, name, actor],
    )

  it('o 21º objeto dá too_many_cover_uploads; viewer e não membro recebem só RLS', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    await db.query(
      `insert into storage.objects (bucket_id, name, owner)
       select $1, $2 || '/capa-' || g || '.jpg', $3 from generate_series(1, 19) g`,
      [BUCKET, trip, owner],
    )

    expect(await upload(editor, `${trip}/vigesima.jpg`)).toBe(1)
    await expect(upload(owner, `${trip}/excesso.jpg`)).rejects.toMatchObject(TOO_MANY_COVERS)
    await expect(upload(viewer, `${trip}/viewer.jpg`)).rejects.toMatchObject(RLS_VIOLATION)
    await expect(upload(outsider, `${trip}/intruso.jpg`)).rejects.toMatchObject(RLS_VIOLATION)

    // Outra viagem não é afetada.
    const other = await createTrip(db, owner)
    expect(await upload(owner, `${other}/capa.jpg`)).toBe(1)

    // Atualizar no lugar (upsert) com a pasta cheia continua funcionando.
    expect(
      await mutateAs(
        db,
        owner,
        'update storage.objects set owner_id = $1 where bucket_id = $2 and name = $3',
        [owner, BUCKET, `${trip}/vigesima.jpg`],
      ),
    ).toBe(1)

    // Mover de outra pasta para a pasta cheia também conta.
    await expect(
      mutateAs(
        db,
        owner,
        'update storage.objects set name = $1 where bucket_id = $2 and name = $3',
        [`${trip}/movida.jpg`, BUCKET, `${other}/capa.jpg`],
      ),
    ).rejects.toMatchObject(TOO_MANY_COVERS)

    // Apagar libera espaço.
    expect(
      await mutateAs(db, editor, 'delete from storage.objects where bucket_id = $1 and name = $2', [
        BUCKET,
        `${trip}/vigesima.jpg`,
      ]),
    ).toBe(1)
    expect(await upload(editor, `${trip}/nova.jpg`)).toBe(1)
  })

  it('upsert (INSERT ... ON CONFLICT DO UPDATE) do mesmo name passa com a pasta cheia', async () => {
    const { owner, editor, trip } = await setup()
    await db.query(
      `insert into storage.objects (bucket_id, name, owner)
       select $1, $2 || '/capa-' || g || '.jpg', $3 from generate_series(1, 20) g`,
      [BUCKET, trip, owner],
    )
    const upsert = (actor: string, name: string) =>
      mutateAs(
        db,
        actor,
        `insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3::uuid, $3::text)
         on conflict (bucket_id, name) do update set owner_id = excluded.owner_id`,
        [BUCKET, name, actor],
      )

    // Sobrescrever um arquivo existente pelo caminho do Storage API.
    expect(await upsert(editor, `${trip}/capa-1.jpg`)).toBe(1)
    const [row] = await superSelect<{ owner_id: string | null }>(
      'select owner_id from storage.objects where bucket_id = $1 and name = $2',
      [BUCKET, `${trip}/capa-1.jpg`],
    )
    expect(row?.owner_id).toBe(editor)

    // Name novo continua recusado, com ou sem ON CONFLICT.
    await expect(upsert(owner, `${trip}/nova.jpg`)).rejects.toMatchObject(TOO_MANY_COVERS)
    await expect(upload(owner, `${trip}/nova.jpg`)).rejects.toMatchObject(TOO_MANY_COVERS)

    // INSERT puro do mesmo name não abre vaga: cai na unique (bucket_id, name).
    await expect(upload(owner, `${trip}/capa-2.jpg`)).rejects.toMatchObject({ code: '23505' })

    // UPDATE puro no lugar continua passando.
    expect(
      await mutateAs(
        db,
        owner,
        'update storage.objects set owner_id = $1 where bucket_id = $2 and name = $3',
        [owner, BUCKET, `${trip}/capa-2.jpg`],
      ),
    ).toBe(1)
    expect(
      await count('from storage.objects where bucket_id = $1 and name like $2', [
        BUCKET,
        `${trip}/%`,
      ]),
    ).toBe(20)
  })

  it('curingas de LIKE em name não alteram a contagem da pasta', async () => {
    const { owner, trip } = await setup()
    // 19 objetos na pasta, com '%' e '_' no nome do arquivo (contam normalmente).
    await db.query(
      `insert into storage.objects (bucket_id, name, owner)
       select $1, $2 || '/a%_' || g || '.jpg', $3 from generate_series(1, 19) g`,
      [BUCKET, trip, owner],
    )
    // Pastas parecidas (um caractere trocado por '_' ou '%', ou prefixo maior) não contam.
    const lastChar = trip.slice(-1)
    const lookalike = lastChar === 'a' ? 'b' : 'a'
    await db.query(
      `insert into storage.objects (bucket_id, name, owner) values
         ($1, $2, $5), ($1, $3, $5), ($1, $4, $5)`,
      [
        BUCKET,
        `${trip.slice(0, -1)}_/x.jpg`,
        `${trip.slice(0, -1)}%/x.jpg`,
        `${trip.slice(0, -1)}${lookalike}/x.jpg`,
        owner,
      ],
    )
    await db.query('insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)', [
      BUCKET,
      `${trip}x/y.jpg`,
      owner,
    ])

    expect(await upload(owner, `${trip}/vigesima_%.jpg`)).toBe(1)
    await expect(upload(owner, `${trip}/excesso.jpg`)).rejects.toMatchObject(TOO_MANY_COVERS)
  })

  it('caminho inválido continua recusado pela RLS, sem erro de cast', async () => {
    const { editor, trip } = await setup()
    for (const name of [
      'nao-e-uuid/capa.jpg',
      `${trip}/sub/capa.jpg`,
      `${trip}/`,
      `${trip.toUpperCase()}/capa.jpg`,
    ]) {
      await expect(upload(editor, name)).rejects.toMatchObject(RLS_VIOLATION)
    }
  })
})

describe('trip_members_guard_joint_household: escopo por viagem', () => {
  it('filtra trip_households e expenses por trip_id', async () => {
    const [def] = await superSelect<{ src: string }>(
      `select prosrc as src from pg_proc
        where oid = 'public.trip_members_guard_joint_household()'::regprocedure`,
    )
    const src = (def?.src ?? '').replace(/--[^\n]*/g, '').replace(/\s+/g, ' ')
    expect(src).toContain('where h.trip_id = new.trip_id and h.id = any (v_ids)')
    expect(src).toContain('where e.trip_id = new.trip_id and e.paid_by_household_id = any (v_ids)')
  })

  it('continua travando a composição de núcleo com despesa conjunta', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const [household] = await queryAs<{ id: string }>(
      db,
      owner,
      "insert into public.trip_households (trip_id, name, kind) values ($1, 'Família', 'family') returning id",
      [trip],
    )
    const setHousehold = (user: string, id: string | null) =>
      mutateAs(
        db,
        owner,
        'update public.trip_members set household_id = $1 where trip_id = $2 and user_id = $3',
        [id, trip, user],
      )
    expect(await setHousehold(owner, household?.id ?? null)).toBe(1)
    expect(await setHousehold(editor, household?.id ?? null)).toBe(1)
    await createExpense(owner, trip, owner, household?.id)

    await expect(setHousehold(viewer, household?.id ?? null)).rejects.toMatchObject(
      HOUSEHOLD_HAS_JOINT,
    )
    await expect(setHousehold(editor, null)).rejects.toMatchObject(HOUSEHOLD_HAS_JOINT)
  })
})

describe('handle_new_user: nome padrão sem e-mail', () => {
  it.each([
    [{}, 'Viajante'],
    [{ display_name: '   ' }, 'Viajante'],
    [{ display_name: ' Ana ' }, 'Ana'],
    [{ full_name: 'Bia Lima' }, 'Bia Lima'],
  ])('metadata %j → %s', async (metadata, expected) => {
    const id = await signUp(db, 'cadastro', metadata)
    expect(
      await superSelect('select display_name from public.profiles where id = $1', [id]),
    ).toEqual([{ display_name: expected }])
  })

  it('o nome não contém nenhuma parte do e-mail', async () => {
    const id = await signUp(db, 'segredo-local')
    const [row] = await superSelect<{ display_name: string; email: string }>(
      `select p.display_name, u.email from public.profiles p join auth.users u using (id)
        where p.id = $1`,
      [id],
    )
    expect(row?.display_name).toBe('Viajante')
    expect(row?.email.startsWith('segredo-local')).toBe(true)
  })
})

describe('profiles.avatar_url sem escrita pela API', () => {
  it('authenticated não tem UPDATE na coluna; display_name continua editável', async () => {
    const [privs] = await superSelect<{ avatar: boolean; name: boolean }>(
      `select has_column_privilege('authenticated', 'public.profiles', 'avatar_url', 'UPDATE') as avatar,
              has_column_privilege('authenticated', 'public.profiles', 'display_name', 'UPDATE') as name`,
    )
    expect(privs).toEqual({ avatar: false, name: true })

    const user = await signUp(db, 'avatar')
    await expect(
      mutateAs(db, user, 'update public.profiles set avatar_url = $1 where id = $2', [
        'https://exemplo.test/a.png',
        user,
      ]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    expect(
      await mutateAs(db, user, "update public.profiles set display_name = 'Nova' where id = $1", [
        user,
      ]),
    ).toBe(1)
  })
})

describe('funções novas e alteradas', () => {
  const functions = [
    'public.expenses_enforce_limit()',
    'public.settlements_enforce_limits()',
    'public.trips_guard_currency()',
    'public.trips_enforce_creator_limit()',
    'public.trip_households_enforce_limit()',
    'public.trip_members_guard_joint_household()',
    'public.handle_new_user()',
    'private.can_write_trip_cover(text, text, uuid)',
  ]

  it.each(functions)('%s é SECURITY DEFINER com search_path vazio', async (signature) => {
    const [row] = await superSelect<{ secdef: boolean; config: string[] | null }>(
      'select prosecdef as secdef, proconfig as config from pg_proc where oid = $1::regprocedure',
      [signature],
    )
    expect(row).toEqual({ secdef: true, config: ['search_path=""'] })
  })

  it.each(functions.filter((f) => f.startsWith('public.')))(
    '%s não é executável por anon nem authenticated',
    async (signature) => {
      const [row] = await superSelect<{ anon: boolean; auth: boolean }>(
        `select has_function_privilege('anon', $1, 'EXECUTE') as anon,
                has_function_privilege('authenticated', $1, 'EXECUTE') as auth`,
        [signature],
      )
      expect(row).toEqual({ anon: false, auth: false })
    },
  )

  it('can_write_trip_cover: só authenticated executa (anon não)', async () => {
    const [row] = await superSelect<{ anon: boolean; auth: boolean }>(
      `select has_function_privilege('anon', 'private.can_write_trip_cover(text, text, uuid)', 'EXECUTE') as anon,
              has_function_privilege('authenticated', 'private.can_write_trip_cover(text, text, uuid)', 'EXECUTE') as auth`,
    )
    expect(row).toEqual({ anon: false, auth: true })
  })
})
