// @vitest-environment node
/**
 * Conta conjunta: expenses.paid_by_household_id (despesa paga pelo núcleo), validação nas RPCs
 * create_expense/update_expense e trava da composição de núcleos com despesas conjuntas.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addMember, createTestDb, createTrip, mutateAs, queryAs, signUp } from './harness.ts'

const err = (code: string, message: string) => ({ code, message })
const NOT_EDITOR = err('42501', 'not_trip_editor')
const HOUSEHOLD_NOT_FOUND = err('P0001', 'household_not_found')
const PAID_BY_NOT_IN_HOUSEHOLD = err('P0001', 'paid_by_not_in_household')
const HOUSEHOLD_HAS_JOINT = err('P0001', 'household_has_joint_expenses')
const MEMBER_HAS_FINANCE = err('P0001', 'member_has_finance')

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

async function createHousehold(actor: string, trip: string, name: string): Promise<string> {
  const rows = await queryAs<{ id: string }>(
    db,
    actor,
    "insert into public.trip_households (trip_id, name, kind) values ($1, $2, 'family') returning id",
    [trip, name],
  )
  const id = rows[0]?.id
  if (id === undefined) throw new Error('núcleo não criado')
  return id
}

const setHousehold = (actor: string, trip: string, user: string, household: string | null) =>
  mutateAs(
    db,
    actor,
    'update public.trip_members set household_id = $1 where trip_id = $2 and user_id = $3',
    [household, trip, user],
  )

const removeMember = (actor: string, trip: string, user: string) =>
  mutateAs(db, actor, 'delete from public.trip_members where trip_id = $1 and user_id = $2', [
    trip,
    user,
  ])

interface Setup {
  owner: string
  editor: string
  viewer: string
  partner: string
  outsider: string
  trip: string
  /** Núcleo {owner, partner}. */
  household: string
}

/** Viagem com owner, editor, viewer e partner; núcleo {owner, partner}. */
async function setup(): Promise<Setup> {
  const owner = await signUp(db, 'owner')
  const editor = await signUp(db, 'editor')
  const viewer = await signUp(db, 'viewer')
  const partner = await signUp(db, 'partner')
  const outsider = await signUp(db, 'outsider')
  const trip = await createTrip(db, owner)
  await addMember(db, owner, trip, editor, 'editor')
  await addMember(db, owner, trip, viewer, 'viewer')
  await addMember(db, owner, trip, partner, 'viewer')
  const household = await createHousehold(owner, trip, 'Casa')
  expect(await setHousehold(owner, trip, owner, household)).toBe(1)
  expect(await setHousehold(owner, trip, partner, household)).toBe(1)
  return { owner, editor, viewer, partner, outsider, trip, household }
}

interface ExpenseInput {
  paid_by: string
  amount_cents: number
  splits: { user_id: string; amount_cents: number }[]
  household?: string | null
  split_mode?: 'equal' | 'by_amount'
}

function expenseArgs(input: ExpenseInput): unknown[] {
  return [
    input.paid_by,
    input.amount_cents,
    'Almoço',
    'alimentacao',
    '2027-01-12',
    input.split_mode ?? 'equal',
    JSON.stringify(input.splits),
  ]
}

async function createExpense(actor: string, trip: string, input: ExpenseInput): Promise<string> {
  const rows = await queryAs<{ id: string }>(
    db,
    actor,
    'select public.create_expense($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9) as id',
    [trip, ...expenseArgs(input), input.household ?? null],
  )
  const id = rows[0]?.id
  if (id === undefined) throw new Error('create_expense não devolveu id')
  return id
}

function updateExpense(actor: string, expense: string, input: ExpenseInput) {
  return queryAs<{ id: string }>(
    db,
    actor,
    'select public.update_expense($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9) as id',
    [expense, ...expenseArgs(input), input.household ?? null],
  )
}

const payerHouseholdOf = async (expense: string) =>
  (
    await superSelect<{ h: string | null }>(
      'select paid_by_household_id as h from public.expenses where id = $1',
      [expense],
    )
  )[0]?.h

/** Almoço de R$ 200 pago pela conta do núcleo {owner, partner}, dividido igual entre os dois. */
const jointLunch = (s: Setup): ExpenseInput => ({
  paid_by: s.owner,
  amount_cents: 20000,
  household: s.household,
  splits: [
    { user_id: s.owner, amount_cents: 10000 },
    { user_id: s.partner, amount_cents: 10000 },
  ],
})

describe('despesa paga pela conta conjunta', () => {
  it('owner/editor criam despesa conjunta válida; membros leem paid_by_household_id', async () => {
    const s = await setup()
    const byEditor = await createExpense(s.editor, s.trip, jointLunch(s))
    const byOwner = await createExpense(s.owner, s.trip, { ...jointLunch(s), paid_by: s.partner })
    expect(await payerHouseholdOf(byEditor)).toBe(s.household)
    expect(await payerHouseholdOf(byOwner)).toBe(s.household)
    const visible = await queryAs<{ id: string; paid_by_household_id: string }>(
      db,
      s.viewer,
      'select id, paid_by_household_id from public.expenses where id = $1',
      [byEditor],
    )
    expect(visible).toEqual([{ id: byEditor, paid_by_household_id: s.household }])
  })

  it('paid_by fora do núcleo é recusado', async () => {
    const s = await setup()
    await expect(
      createExpense(s.owner, s.trip, { ...jointLunch(s), paid_by: s.editor }),
    ).rejects.toMatchObject(PAID_BY_NOT_IN_HOUSEHOLD)
  })

  it('núcleo de outra viagem ou inexistente é recusado (mesmo erro)', async () => {
    const s = await setup()
    const otherTrip = await createTrip(db, s.owner)
    const foreign = await createHousehold(s.owner, otherTrip, 'Outra')
    await expect(
      createExpense(s.owner, s.trip, { ...jointLunch(s), household: foreign }),
    ).rejects.toMatchObject(HOUSEHOLD_NOT_FOUND)
    await expect(
      createExpense(s.owner, s.trip, {
        ...jointLunch(s),
        household: '00000000-0000-4000-8000-000000000000',
      }),
    ).rejects.toMatchObject(HOUSEHOLD_NOT_FOUND)
    expect(
      await superSelect('select 1 from public.expenses where trip_id = $1', [s.trip]),
    ).toHaveLength(0)
  })

  it('viewer, membro do núcleo e não membro não usam as RPCs (not_trip_editor antes de validar o núcleo)', async () => {
    const s = await setup()
    await expect(createExpense(s.partner, s.trip, jointLunch(s))).rejects.toMatchObject(NOT_EDITOR)
    await expect(createExpense(s.viewer, s.trip, jointLunch(s))).rejects.toMatchObject(NOT_EDITOR)
    await expect(
      createExpense(s.outsider, s.trip, {
        ...jointLunch(s),
        household: '00000000-0000-4000-8000-000000000000',
      }),
    ).rejects.toMatchObject(NOT_EDITOR)
    const id = await createExpense(s.owner, s.trip, { ...jointLunch(s), household: null })
    await expect(updateExpense(s.viewer, id, jointLunch(s))).rejects.toMatchObject(NOT_EDITOR)
    expect(await payerHouseholdOf(id)).toBeNull()
  })

  it('a chamada antiga, sem o parâmetro novo, continua funcionando (default null)', async () => {
    const s = await setup()
    const splits = JSON.stringify([{ user_id: s.editor, amount_cents: 1000 }])
    const rows = await queryAs<{ id: string }>(
      db,
      s.editor,
      `select public.create_expense($1, $2, 1000, 'Táxi', 'transporte', '2027-01-12', 'equal',
                                    $3::jsonb) as id`,
      [s.trip, s.owner, splits],
    )
    const id = rows[0]?.id
    if (id === undefined) throw new Error('sem id')
    expect(await payerHouseholdOf(id)).toBeNull()

    // Nomeada, como o PostgREST chama (sem p_paid_by_household_id).
    await queryAs(
      db,
      s.editor,
      `select public.update_expense(p_expense_id => $1, p_paid_by => $2, p_amount_cents => 1000,
              p_description => 'Táxi', p_category => 'transporte', p_spent_on => '2027-01-12',
              p_split_mode => 'equal', p_splits => $3::jsonb)`,
      [id, s.owner, splits],
    )
    expect(await payerHouseholdOf(id)).toBeNull()
  })

  it('update_expense troca para conjunta e de volta; ao voltar, a composição destrava', async () => {
    const s = await setup()
    const individual: ExpenseInput = { ...jointLunch(s), household: null }
    const id = await createExpense(s.editor, s.trip, individual)
    expect(await payerHouseholdOf(id)).toBeNull()

    expect(await updateExpense(s.editor, id, jointLunch(s))).toEqual([{ id }])
    expect(await payerHouseholdOf(id)).toBe(s.household)
    await expect(
      updateExpense(s.editor, id, { ...jointLunch(s), paid_by: s.editor }),
    ).rejects.toMatchObject(PAID_BY_NOT_IN_HOUSEHOLD)
    expect(await payerHouseholdOf(id)).toBe(s.household)
    await expect(setHousehold(s.owner, s.trip, s.editor, s.household)).rejects.toMatchObject(
      HOUSEHOLD_HAS_JOINT,
    )

    expect(await updateExpense(s.owner, id, individual)).toEqual([{ id }])
    expect(await payerHouseholdOf(id)).toBeNull()
    expect(await setHousehold(s.owner, s.trip, s.editor, s.household)).toBe(1)
  })
})

describe('composição travada de núcleo com despesa conjunta', () => {
  it('ninguém entra, sai ou troca de núcleo', async () => {
    const s = await setup()
    await createExpense(s.owner, s.trip, jointLunch(s))
    const other = await createHousehold(s.owner, s.trip, 'Outra casa')

    // Entrar.
    await expect(setHousehold(s.owner, s.trip, s.editor, s.household)).rejects.toMatchObject(
      HOUSEHOLD_HAS_JOINT,
    )
    // Sair (para nenhum núcleo) e trocar de núcleo, inclusive pelo editor.
    await expect(setHousehold(s.owner, s.trip, s.partner, null)).rejects.toMatchObject(
      HOUSEHOLD_HAS_JOINT,
    )
    await expect(setHousehold(s.editor, s.trip, s.owner, other)).rejects.toMatchObject(
      HOUSEHOLD_HAS_JOINT,
    )
    const members = await superSelect<{ user_id: string }>(
      'select user_id from public.trip_members where household_id = $1 order by user_id',
      [s.household],
    )
    expect(members.map((m) => m.user_id)).toEqual([s.owner, s.partner].sort())

    // Outros núcleos continuam livres.
    expect(await setHousehold(s.owner, s.trip, s.editor, other)).toBe(1)
    expect(await setHousehold(s.owner, s.trip, s.editor, null)).toBe(1)
  })

  it('o núcleo não pode ser apagado', async () => {
    const s = await setup()
    await createExpense(s.owner, s.trip, jointLunch(s))
    await expect(
      mutateAs(db, s.owner, 'delete from public.trip_households where id = $1', [s.household]),
    ).rejects.toMatchObject(HOUSEHOLD_HAS_JOINT)
    expect(
      await superSelect('select 1 from public.trip_households where id = $1', [s.household]),
    ).toHaveLength(1)
  })

  it('membro do núcleo sem outra movimentação não é removido nem sai (member_has_finance)', async () => {
    const s = await setup()
    // Despesa conjunta paga pelo owner, só com parte do owner: partner não tem parte nem pagou.
    const id = await createExpense(s.owner, s.trip, {
      paid_by: s.owner,
      amount_cents: 5000,
      household: s.household,
      split_mode: 'by_amount',
      splits: [{ user_id: s.owner, amount_cents: 5000 }],
    })
    await expect(removeMember(s.owner, s.trip, s.partner)).rejects.toMatchObject(MEMBER_HAS_FINANCE)
    await expect(removeMember(s.partner, s.trip, s.partner)).rejects.toMatchObject(
      MEMBER_HAS_FINANCE,
    )

    // Sem a despesa conjunta, partner pode sair.
    expect(await mutateAs(db, s.owner, 'delete from public.expenses where id = $1', [id])).toBe(1)
    expect(await removeMember(s.partner, s.trip, s.partner)).toBe(1)
  })

  it('apagar a viagem com despesa conjunta funciona', async () => {
    const s = await setup()
    await createExpense(s.owner, s.trip, jointLunch(s))
    expect(await mutateAs(db, s.owner, 'delete from public.trips where id = $1', [s.trip])).toBe(1)
    for (const table of ['expenses', 'expense_splits', 'trip_households', 'trip_members']) {
      expect(
        await superSelect(`select 1 from public.${table} where trip_id = $1`, [s.trip]),
      ).toHaveLength(0)
    }
  })

  it('FK composta (ON DELETE RESTRICT) recusa núcleo de outra viagem fora das RPCs', async () => {
    const s = await setup()
    const id = await createExpense(s.owner, s.trip, { ...jointLunch(s), household: null })
    const otherTrip = await createTrip(db, s.owner)
    const foreign = await createHousehold(s.owner, otherTrip, 'Outra')
    await expect(
      db.query('update public.expenses set paid_by_household_id = $1 where id = $2', [foreign, id]),
    ).rejects.toMatchObject({ code: '23503' })
    const fk = await superSelect(
      `select confdeltype as on_delete, condeferrable as deferrable
         from pg_constraint where conname = 'expenses_paid_by_household_fkey'`,
    )
    expect(fk).toEqual([{ on_delete: 'r', deferrable: false }])
  })
})

describe('assinatura das RPCs', () => {
  it('só existe a versão nova (create com 11 parâmetros e 3 defaults; update com 10 e 2), sem sobrecarga', async () => {
    const rows = await superSelect(
      `select p.proname as name, p.oid::regprocedure::text as signature,
              p.pronargdefaults as defaults
         from pg_proc p
        where p.pronamespace = 'public'::regnamespace
          and p.proname in ('create_expense', 'update_expense')
        order by 1`,
    )
    expect(rows).toEqual([
      {
        name: 'create_expense',
        signature:
          'create_expense(uuid,uuid,bigint,text,text,date,expense_split_mode,jsonb,uuid,uuid,integer)',
        defaults: 3,
      },
      {
        name: 'update_expense',
        signature:
          'update_expense(uuid,uuid,bigint,text,text,date,expense_split_mode,jsonb,uuid,integer)',
        defaults: 2,
      },
    ])
  })

  it('não há GRANT de escrita em paid_by_household_id pela API', async () => {
    const rows = await superSelect<{ ins: boolean; upd: boolean }>(
      `select has_column_privilege('authenticated', 'public.expenses', 'paid_by_household_id', 'INSERT') as ins,
              has_column_privilege('authenticated', 'public.expenses', 'paid_by_household_id', 'UPDATE') as upd`,
    )
    expect(rows).toEqual([{ ins: false, upd: false }])
  })
})
