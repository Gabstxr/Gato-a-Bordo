// @vitest-environment node
/**
 * create_expense idempotente (20261203000001): o cliente gera o id (p_expense_id) e o reenvia
 * em todas as tentativas; o reenvio igual não duplica, o reenvio com dados diferentes é recusado.
 *
 * Limite conhecido: o PGlite tem uma conexão só, então a corrida entre duas chamadas simultâneas
 * com o mesmo id (caminho unique_violation em expenses_pkey) não é exercitada aqui.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addMember, createTestDb, createTrip, queryAs, signUp } from './harness.ts'

const err = (code: string, message: string) => ({ code, message })
const NOT_EDITOR = err('42501', 'not_trip_editor')
const ALREADY_SAVED = err('P0001', 'expense_already_saved')
const ID_CONFLICT = err('P0001', 'expense_id_conflict')

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

interface Setup {
  owner: string
  editor: string
  viewer: string
  trip: string
}

/** Viagem de 2027-01-10 a 2027-01-20 com owner, editor e viewer. */
async function setup(): Promise<Setup> {
  const owner = await signUp(db, 'owner')
  const editor = await signUp(db, 'editor')
  const viewer = await signUp(db, 'viewer')
  const trip = await createTrip(db, owner)
  await addMember(db, owner, trip, editor, 'editor')
  await addMember(db, owner, trip, viewer, 'viewer')
  return { owner, editor, viewer, trip }
}

interface Input {
  paid_by: string
  amount_cents: number
  splits: { user_id: string; amount_cents: number; shares?: number }[]
  description?: string
  category?: string
  spent_on?: string
  split_mode?: 'equal' | 'by_amount' | 'by_share'
  paid_by_household_id?: string | null
}

async function create(
  userId: string,
  tripId: string,
  input: Input,
  expenseId: string | null,
): Promise<string> {
  const rows = await queryAs<{ id: string }>(
    db,
    userId,
    `select public.create_expense($1, $2, $3, $4, $5, $6, $7::public.expense_split_mode,
                                  $8::jsonb, $9, $10) as id`,
    [
      tripId,
      input.paid_by,
      input.amount_cents,
      input.description ?? 'Jantar',
      input.category ?? 'alimentacao',
      input.spent_on ?? '2027-01-12',
      input.split_mode ?? 'by_amount',
      JSON.stringify(input.splits),
      input.paid_by_household_id ?? null,
      expenseId,
    ],
  )
  const id = rows[0]?.id
  if (id === undefined) throw new Error('create_expense não devolveu id')
  return id
}

async function countExpenses(trip: string): Promise<number> {
  const rows = (
    await db.query<{ n: number }>(
      'select count(*)::int as n from public.expenses where trip_id = $1',
      [trip],
    )
  ).rows
  return rows[0]?.n ?? -1
}

async function splitsOf(expense: string) {
  return (
    await db.query<{ user_id: string; amount_cents: string }>(
      'select user_id, amount_cents::text from public.expense_splits where expense_id = $1 order by user_id',
      [expense],
    )
  ).rows
}

async function realtimeCount(): Promise<number> {
  const rows = (await db.query<{ n: number }>('select count(*)::int as n from realtime.messages'))
    .rows
  return rows[0]?.n ?? -1
}

const newId = () => crypto.randomUUID()

function base(s: Setup): Input {
  return {
    paid_by: s.owner,
    amount_cents: 9000,
    splits: [
      { user_id: s.owner, amount_cents: 3000 },
      { user_id: s.editor, amount_cents: 3000 },
      { user_id: s.viewer, amount_cents: 3000 },
    ],
  }
}

describe('create_expense com p_expense_id', () => {
  it('cria com o id enviado pelo cliente', async () => {
    const s = await setup()
    const id = newId()
    expect(await create(s.editor, s.trip, base(s), id)).toBe(id)
    expect(await countExpenses(s.trip)).toBe(1)
    expect(await splitsOf(id)).toHaveLength(3)
  })

  it('reenvio com os mesmos dados devolve o mesmo id, sem duplicar nem gravar nada', async () => {
    const s = await setup()
    const id = newId()
    await create(s.editor, s.trip, base(s), id)
    const before = await splitsOf(id)
    const messages = await realtimeCount()
    const updatedAt = (
      await db.query<{ u: string }>(
        'select updated_at::text as u from public.expenses where id = $1',
        [id],
      )
    ).rows[0]?.u

    expect(await create(s.editor, s.trip, base(s), id)).toBe(id)
    // Descrição com espaços nas pontas é a mesma (o banco grava com btrim) e a ordem das
    // partes não importa.
    const reordered = {
      ...base(s),
      description: '  Jantar ',
      splits: [...base(s).splits].reverse(),
    }
    expect(await create(s.editor, s.trip, reordered, id)).toBe(id)

    expect(await countExpenses(s.trip)).toBe(1)
    expect(await splitsOf(id)).toEqual(before)
    expect(await realtimeCount()).toBe(messages)
    const after = (
      await db.query<{ u: string }>(
        'select updated_at::text as u from public.expenses where id = $1',
        [id],
      )
    ).rows[0]?.u
    expect(after).toBe(updatedAt)
  })

  it('reenvio com dados diferentes é recusado e nada muda', async () => {
    const s = await setup()
    const id = newId()
    await create(s.editor, s.trip, base(s), id)
    const before = await splitsOf(id)

    const variants: Input[] = [
      {
        ...base(s),
        amount_cents: 9001,
        splits: [...base(s).splits.slice(0, 2), { user_id: s.viewer, amount_cents: 3001 }],
      },
      { ...base(s), description: 'Almoço' },
      { ...base(s), category: 'transporte' },
      { ...base(s), spent_on: '2027-01-13' },
      { ...base(s), paid_by: s.editor },
      {
        ...base(s),
        splits: [
          { user_id: s.owner, amount_cents: 4500 },
          { user_id: s.editor, amount_cents: 4500 },
        ],
      },
    ]
    for (const variant of variants) {
      await expect(create(s.editor, s.trip, variant, id)).rejects.toMatchObject(ALREADY_SAVED)
    }

    expect(await countExpenses(s.trip)).toBe(1)
    expect(await splitsOf(id)).toEqual(before)
  })

  it('id de despesa de outra viagem ou de outro autor dá expense_id_conflict', async () => {
    const s = await setup()
    const other = await setup()
    const id = newId()
    await create(s.editor, s.trip, base(s), id)

    // Outro autor na mesma viagem, mesmos dados.
    await expect(create(s.owner, s.trip, base(s), id)).rejects.toMatchObject(ID_CONFLICT)
    // Editor de outra viagem.
    await expect(create(other.editor, other.trip, base(other), id)).rejects.toMatchObject(
      ID_CONFLICT,
    )
    expect(await countExpenses(other.trip)).toBe(0)
  })

  it('viewer e não membro recebem not_trip_editor antes da conferência (nada vaza)', async () => {
    const s = await setup()
    const outsider = await signUp(db, 'outsider')
    const id = newId()
    await create(s.editor, s.trip, base(s), id)

    await expect(create(s.viewer, s.trip, base(s), id)).rejects.toMatchObject(NOT_EDITOR)
    await expect(create(outsider, s.trip, base(s), id)).rejects.toMatchObject(NOT_EDITOR)
  })

  it('sem p_expense_id continua criando uma despesa nova a cada chamada (chamada antiga)', async () => {
    const s = await setup()
    const a = await create(s.editor, s.trip, base(s), null)
    const b = await create(s.editor, s.trip, base(s), null)
    expect(a).not.toBe(b)
    expect(await countExpenses(s.trip)).toBe(2)

    const legacy = await queryAs<{ id: string }>(
      db,
      s.editor,
      `select public.create_expense($1, $2, 9000, 'Jantar', 'alimentacao', '2027-01-12',
                                    'by_amount', $3::jsonb) as id`,
      [s.trip, s.owner, JSON.stringify(base(s).splits)],
    )
    expect(legacy[0]?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(await countExpenses(s.trip)).toBe(3)
  })

  it('modo, cotas e conta conjunta também entram na conferência', async () => {
    const s = await setup()
    const household = (
      await queryAs<{ id: string }>(
        db,
        s.owner,
        "insert into public.trip_households (trip_id, name, kind) values ($1, 'Casa', 'family') returning id",
        [s.trip],
      )
    )[0]?.id
    if (household === undefined) throw new Error('núcleo não criado')
    await queryAs(
      db,
      s.owner,
      'update public.trip_members set household_id = $1 where trip_id = $2 and user_id in ($3, $4)',
      [household, s.trip, s.owner, s.editor],
    )

    // Modo: equal contra by_amount com as mesmas partes.
    const byAmount = newId()
    await create(s.editor, s.trip, base(s), byAmount)
    await expect(
      create(s.editor, s.trip, { ...base(s), split_mode: 'equal' }, byAmount),
    ).rejects.toMatchObject(ALREADY_SAVED)

    // Conta conjunta: com e sem p_paid_by_household_id, nos dois sentidos.
    const joint = newId()
    await create(s.editor, s.trip, { ...base(s), paid_by_household_id: household }, joint)
    expect(
      await create(s.editor, s.trip, { ...base(s), paid_by_household_id: household }, joint),
    ).toBe(joint)
    await expect(create(s.editor, s.trip, base(s), joint)).rejects.toMatchObject(ALREADY_SAVED)
    await expect(
      create(s.editor, s.trip, { ...base(s), paid_by_household_id: household }, byAmount),
    ).rejects.toMatchObject(ALREADY_SAVED)

    // Cotas: mesmos valores, cotas diferentes.
    const shared: Input = {
      paid_by: s.owner,
      amount_cents: 9000,
      split_mode: 'by_share',
      splits: [
        { user_id: s.owner, amount_cents: 3000, shares: 1 },
        { user_id: s.editor, amount_cents: 6000, shares: 2 },
      ],
    }
    const byShare = newId()
    await create(s.editor, s.trip, shared, byShare)
    expect(await create(s.editor, s.trip, shared, byShare)).toBe(byShare)
    await expect(
      create(
        s.editor,
        s.trip,
        {
          ...shared,
          splits: [
            { user_id: s.owner, amount_cents: 3000, shares: 2 },
            { user_id: s.editor, amount_cents: 6000, shares: 4 },
          ],
        },
        byShare,
      ),
    ).rejects.toMatchObject(ALREADY_SAVED)

    // Parte repetida no payload não passa por "igual".
    await expect(
      create(
        s.editor,
        s.trip,
        { ...base(s), splits: [...base(s).splits, { user_id: s.viewer, amount_cents: 3000 }] },
        byAmount,
      ),
    ).rejects.toMatchObject(ALREADY_SAVED)
    expect(await countExpenses(s.trip)).toBe(3)
  })

  it('a validação continua valendo para id novo', async () => {
    const s = await setup()
    await expect(
      create(s.editor, s.trip, { ...base(s), amount_cents: 9001 }, newId()),
    ).rejects.toMatchObject(err('P0001', 'split_sum_mismatch'))
    expect(await countExpenses(s.trip)).toBe(0)
  })
})

describe('corrida com o mesmo id (fonte da função; o PGlite não tem duas conexões)', () => {
  it('a pkey de expenses se chama expenses_pkey', async () => {
    const rows = (
      await db.query<{ name: string }>(
        `select conname as name from pg_constraint
          where conrelid = 'public.expenses'::regclass and contype = 'p'`,
      )
    ).rows
    expect(rows).toEqual([{ name: 'expenses_pkey' }])
  })

  it('unique_violation em expenses_pkey cai na conferência; outro erro é relançado', async () => {
    const def = (
      await db.query<{ src: string }>(
        'select prosrc as src from pg_proc where oid = $1::regprocedure',
        [
          'public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, uuid, integer)',
        ],
      )
    ).rows[0]
    if (def === undefined) throw new Error('create_expense não encontrada')
    const src = def.src
      .replace(/--[^\n]*/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
    const handler = src.indexOf('exception when unique_violation then')
    const constraint = src.indexOf("v_constraint is distinct from 'expenses_pkey' then raise;")
    const replay = src.indexOf('private.check_expense_replay(', handler)
    expect(handler).toBeGreaterThan(src.indexOf('insert into public.expenses'))
    expect(constraint).toBeGreaterThan(handler)
    expect(replay).toBeGreaterThan(constraint)
    expect(src.indexOf('raise;', replay)).toBeGreaterThan(replay)
  })
})

describe('privilégios', () => {
  it('check_expense_replay não é executável pela API', async () => {
    const rows = (
      await db.query<{ role: string; can: boolean }>(
        `select r as role,
                has_function_privilege(r,
                  'private.check_expense_replay(uuid, uuid, uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, integer)',
                  'execute') as can
           from unnest(array['anon', 'authenticated']) r`,
      )
    ).rows
    expect(rows).toEqual([
      { role: 'anon', can: false },
      { role: 'authenticated', can: false },
    ])
  })

  it('create_expense: só authenticated executa', async () => {
    const sig =
      'public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, uuid, integer)'
    const rows = (
      await db.query<{ anon: boolean; auth: boolean }>(
        `select has_function_privilege('anon', $1, 'execute') as anon,
                has_function_privilege('authenticated', $1, 'execute') as auth`,
        [sig],
      )
    ).rows
    expect(rows).toEqual([{ anon: false, auth: true }])
  })
})
