// @vitest-environment node
/**
 * Pessoas fora do app (20261209000001): expenses.extra_people conta pessoas sem conta na
 * divisão igual. A parte delas (total − soma das partes) não é gravada como parte de ninguém;
 * o motor do cliente a põe na conta de quem pagou.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addMember, createTestDb, createTrip, mutateAs, queryAs, signUp } from './harness.ts'

const err = (code: string, message: string) => ({ code, message })
const NOT_EDITOR = err('42501', 'not_trip_editor')
const INVALID_EXTRA = err('22023', 'invalid_extra_people')
const NOT_EQUAL = err('P0001', 'split_not_equal')
const SUM_MISMATCH = err('P0001', 'split_sum_mismatch')
const ALREADY_SAVED = err('P0001', 'expense_already_saved')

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
  outsider: string
  trip: string
}

/** Viagem de 2027-01-10 a 2027-01-20 com owner, editor, viewer e um não membro. */
async function setup(): Promise<Setup> {
  const owner = await signUp(db, 'owner')
  const editor = await signUp(db, 'editor')
  const viewer = await signUp(db, 'viewer')
  const outsider = await signUp(db, 'outsider')
  const trip = await createTrip(db, owner)
  await addMember(db, owner, trip, editor, 'editor')
  await addMember(db, owner, trip, viewer, 'viewer')
  return { owner, editor, viewer, outsider, trip }
}

type Splits = { user_id: string; amount_cents: number; shares?: number }[]

interface Input {
  amount: number
  splits: Splits
  extra: number | null
  mode?: 'equal' | 'by_amount' | 'by_share'
  paidBy?: string
}

async function create(
  userId: string,
  s: Setup,
  input: Input,
  expenseId: string | null = null,
): Promise<string> {
  const rows = await queryAs<{ id: string }>(
    db,
    userId,
    `select public.create_expense($1, $2, $3, 'Jantar', 'alimentacao', '2027-01-12',
                                  $4::public.expense_split_mode, $5::jsonb, null, $6, $7) as id`,
    [
      s.trip,
      input.paidBy ?? s.owner,
      input.amount,
      input.mode ?? 'equal',
      JSON.stringify(input.splits),
      expenseId,
      input.extra,
    ],
  )
  const id = rows[0]?.id
  if (id === undefined) throw new Error('create_expense não devolveu id')
  return id
}

async function update(userId: string, expenseId: string, input: Input): Promise<void> {
  await queryAs(
    db,
    userId,
    `select public.update_expense($1, $2, $3, 'Jantar', 'alimentacao', '2027-01-12',
                                  $4::public.expense_split_mode, $5::jsonb, null, $6)`,
    [
      expenseId,
      input.paidBy ?? '',
      input.amount,
      input.mode ?? 'equal',
      JSON.stringify(input.splits),
      input.extra,
    ],
  )
}

async function extraOf(expenseId: string): Promise<number | undefined> {
  return (
    await db.query<{ n: number }>('select extra_people as n from public.expenses where id = $1', [
      expenseId,
    ])
  ).rows[0]?.n
}

const two = (s: Setup, a: number, b: number): Splits => [
  { user_id: s.owner, amount_cents: a },
  { user_id: s.editor, amount_cents: b },
]

describe('create_expense com pessoas fora do app', () => {
  it('grava a contagem; a parte de fora é total − soma das partes', async () => {
    const s = await setup()
    const id = await create(s.editor, s, { amount: 30000, splits: two(s, 10000, 10000), extra: 1 })
    expect(await extraOf(id)).toBe(1)
    const sum = (
      await db.query<{ n: string }>(
        'select sum(amount_cents)::text as n from public.expense_splits where expense_id = $1',
        [id],
      )
    ).rows[0]?.n
    expect(sum).toBe('20000')
  })

  it('resto de centavos: qualquer distribuição com diferença ≤ 1 entre todas as cotas passa', async () => {
    const s = await setup()
    // 100 entre 3 pessoas (2 + 1 de fora): q = 33, resto 1.
    await create(s.owner, s, { amount: 100, splits: two(s, 34, 33), extra: 1 })
    await create(s.owner, s, { amount: 100, splits: two(s, 33, 33), extra: 1 })
    // Total menor que o número de pessoas: a parte de fora pode ser zero.
    await create(s.owner, s, { amount: 2, splits: two(s, 1, 1), extra: 1 })
    // 2 de fora: 1000 entre 4 = 250 cada.
    await create(s.owner, s, { amount: 1000, splits: two(s, 250, 250), extra: 2 })
  })

  it('cotas desiguais com pessoas de fora são recusadas', async () => {
    const s = await setup()
    // Soma = total: a parte de fora ficaria zero com q = 100.
    await expect(
      create(s.owner, s, { amount: 300, splits: two(s, 150, 150), extra: 1 }),
    ).rejects.toMatchObject(NOT_EQUAL)
    // Parte de fora grande demais (2 de fora com 1 parte de 100 cada => fora 100 < 2·100).
    await expect(
      create(s.owner, s, { amount: 400, splits: two(s, 150, 150), extra: 2 }),
    ).rejects.toMatchObject(NOT_EQUAL)
    // Parte de fora maior que a cota (300 entre 3: partes 50 e 50, fora 200).
    await expect(
      create(s.owner, s, { amount: 300, splits: two(s, 50, 50), extra: 1 }),
    ).rejects.toMatchObject(NOT_EQUAL)
  })

  it('soma das partes maior que o total é recusada', async () => {
    const s = await setup()
    await expect(
      create(s.owner, s, { amount: 300, splits: two(s, 200, 200), extra: 1 }),
    ).rejects.toMatchObject(SUM_MISMATCH)
  })

  it('sem pessoas de fora, a soma continua tendo de ser igual ao total', async () => {
    const s = await setup()
    await expect(
      create(s.owner, s, { amount: 300, splits: two(s, 100, 100), extra: 0 }),
    ).rejects.toMatchObject(SUM_MISMATCH)
    // Sem o parâmetro (frontend antigo): default 0.
    const rows = await queryAs<{ id: string }>(
      db,
      s.owner,
      `select public.create_expense($1, $2, 200, 'Jantar', 'alimentacao', '2027-01-12',
                                    'equal', $3::jsonb) as id`,
      [s.trip, s.owner, JSON.stringify(two(s, 100, 100))],
    )
    expect(await extraOf(rows[0]?.id ?? '')).toBe(0)
  })

  it('contagem inválida: nula, negativa, acima de 50 ou fora do modo igual', async () => {
    const s = await setup()
    const splits = two(s, 100, 100)
    for (const extra of [null, -1, 51]) {
      await expect(create(s.owner, s, { amount: 300, splits, extra })).rejects.toMatchObject(
        INVALID_EXTRA,
      )
    }
    await expect(
      create(s.owner, s, { amount: 300, splits, extra: 1, mode: 'by_amount' }),
    ).rejects.toMatchObject(INVALID_EXTRA)
    await expect(
      create(s.owner, s, {
        amount: 300,
        splits: [
          { user_id: s.owner, amount_cents: 150, shares: 1 },
          { user_id: s.editor, amount_cents: 150, shares: 1 },
        ],
        extra: 1,
        mode: 'by_share',
      }),
    ).rejects.toMatchObject(INVALID_EXTRA)
  })

  it('viewer e não membro não criam (mesmo erro de sempre)', async () => {
    const s = await setup()
    const input = { amount: 300, splits: two(s, 100, 100), extra: 1 }
    await expect(create(s.viewer, s, input)).rejects.toMatchObject(NOT_EDITOR)
    await expect(create(s.outsider, s, input)).rejects.toMatchObject(NOT_EDITOR)
  })

  it('reenvio idempotente compara a contagem', async () => {
    const s = await setup()
    const id = crypto.randomUUID()
    const input = { amount: 300, splits: two(s, 100, 100), extra: 1 }
    await create(s.editor, s, input, id)
    expect(await create(s.editor, s, input, id)).toBe(id)
    await expect(
      create(s.editor, s, { amount: 300, splits: two(s, 75, 75), extra: 2 }, id),
    ).rejects.toMatchObject(ALREADY_SAVED)
    expect(await extraOf(id)).toBe(1)
  })
})

describe('update_expense com pessoas fora do app', () => {
  it('liga e desliga a contagem', async () => {
    const s = await setup()
    const id = await create(s.owner, s, { amount: 300, splits: two(s, 150, 150), extra: 0 })
    await update(s.editor, id, {
      amount: 300,
      splits: two(s, 100, 100),
      extra: 1,
      paidBy: s.owner,
    })
    expect(await extraOf(id)).toBe(1)
    await update(s.editor, id, {
      amount: 300,
      splits: two(s, 150, 150),
      extra: 0,
      paidBy: s.owner,
    })
    expect(await extraOf(id)).toBe(0)
  })

  it('sem o parâmetro (aba com o bundle antigo) mantém a contagem gravada', async () => {
    const s = await setup()
    const id = await create(s.owner, s, { amount: 300, splits: two(s, 100, 100), extra: 1 })
    const oldClient = (mode: string, splits: Splits) =>
      queryAs(
        db,
        s.owner,
        `select public.update_expense($1, $2, 300, 'Jantar', 'alimentacao', '2027-01-12',
                                      $3::public.expense_split_mode, $4::jsonb)`,
        [id, s.owner, mode, JSON.stringify(splits)],
      )
    // O formulário antigo redivide só entre os membros (soma = total): recusado, nada muda.
    await expect(oldClient('equal', two(s, 150, 150))).rejects.toMatchObject(NOT_EQUAL)
    expect(await extraOf(id)).toBe(1)
    // Mesmas partes de antes: passa e a contagem continua.
    await oldClient('equal', two(s, 100, 100))
    expect(await extraOf(id)).toBe(1)
    // Troca de modo sem o parâmetro: a contagem vai para 0.
    await oldClient('by_amount', two(s, 200, 100))
    expect(await extraOf(id)).toBe(0)
  })

  it('trocar para outro modo mantendo a contagem: invalid_extra_people', async () => {
    const s = await setup()
    const id = await create(s.owner, s, { amount: 300, splits: two(s, 100, 100), extra: 1 })
    await expect(
      update(s.owner, id, {
        amount: 300,
        splits: [
          { user_id: s.owner, amount_cents: 150, shares: 1 },
          { user_id: s.editor, amount_cents: 150, shares: 1 },
        ],
        extra: 1,
        mode: 'by_share',
        paidBy: s.owner,
      }),
    ).rejects.toMatchObject(INVALID_EXTRA)
    expect(await extraOf(id)).toBe(1)
  })

  it('conta conjunta pagando despesa com pessoas de fora', async () => {
    const s = await setup()
    const household = (
      await queryAs<{ id: string }>(
        db,
        s.owner,
        "insert into public.trip_households (trip_id, name, kind) values ($1, 'Família', 'family') returning id",
        [s.trip],
      )
    )[0]?.id
    if (household === undefined) throw new Error('núcleo não criado')
    for (const user of [s.owner, s.editor]) {
      await mutateAs(
        db,
        s.owner,
        'update public.trip_members set household_id = $1 where trip_id = $2 and user_id = $3',
        [household, s.trip, user],
      )
    }
    const rows = await queryAs<{ id: string }>(
      db,
      s.editor,
      `select public.create_expense($1, $2, 30000, 'Jantar', 'alimentacao', '2027-01-12',
                                    'equal', $3::jsonb, $4, null, 1) as id`,
      [
        s.trip,
        s.editor,
        JSON.stringify([
          { user_id: s.owner, amount_cents: 10000 },
          { user_id: s.viewer, amount_cents: 10000 },
        ]),
        household,
      ],
    )
    const id = rows[0]?.id ?? ''
    expect(await extraOf(id)).toBe(1)
    const joint = (
      await db.query<{ h: string | null }>(
        'select paid_by_household_id as h from public.expenses where id = $1',
        [id],
      )
    ).rows[0]?.h
    expect(joint).toBe(household)
  })

  it('viewer não edita', async () => {
    const s = await setup()
    const id = await create(s.owner, s, { amount: 300, splits: two(s, 100, 100), extra: 1 })
    await expect(
      update(s.viewer, id, { amount: 300, splits: two(s, 150, 150), extra: 0, paidBy: s.owner }),
    ).rejects.toMatchObject(NOT_EDITOR)
    expect(await extraOf(id)).toBe(1)
  })
})

describe('leitura e escrita direta', () => {
  it('membros leem a contagem; não membro não vê a despesa', async () => {
    const s = await setup()
    const id = await create(s.owner, s, { amount: 300, splits: two(s, 100, 100), extra: 1 })
    const sql = 'select extra_people from public.expenses where id = $1'
    expect(await queryAs(db, s.viewer, sql, [id])).toEqual([{ extra_people: 1 }])
    expect(await queryAs(db, s.outsider, sql, [id])).toEqual([])
  })

  it('UPDATE direto da coluna é negado (sem GRANT), até para o owner', async () => {
    const s = await setup()
    const id = await create(s.owner, s, { amount: 300, splits: two(s, 100, 100), extra: 1 })
    await expect(
      mutateAs(db, s.owner, 'update public.expenses set extra_people = 0 where id = $1', [id]),
    ).rejects.toMatchObject({ code: '42501' })
    expect(await extraOf(id)).toBe(1)
  })

  it('a constraint do commit recusa soma menor que o total sem pessoas de fora', async () => {
    const s = await setup()
    const id = await create(s.owner, s, { amount: 300, splits: two(s, 100, 100), extra: 1 })
    // Como superuser (contexto de servidor): zerar a contagem deixa a soma 200 ≠ 300.
    await expect(
      db.query('update public.expenses set extra_people = 0 where id = $1', [id]),
    ).rejects.toMatchObject({ message: 'expense_splits_inconsistent' })
    expect(await extraOf(id)).toBe(1)
  })

  it('a constraint de tabela exige o modo igual', async () => {
    const s = await setup()
    const id = await create(s.owner, s, { amount: 300, splits: two(s, 100, 100), extra: 1 })
    await expect(
      db.query(`update public.expenses set split_mode = 'by_amount' where id = $1`, [id]),
    ).rejects.toMatchObject({ code: '23514' })
  })
})
