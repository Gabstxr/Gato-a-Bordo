// @vitest-environment node
/**
 * Módulo financeiro: núcleos (trip_households), despesas (RPCs create/update_expense),
 * partes (expense_splits), acertos (settlements) e remoção de membro com movimentação.
 */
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
const CHECK_VIOLATION = { code: '23514' }
const FK_VIOLATION = { code: '23503' }
const INCONSISTENT = { code: '23514', message: 'expense_splits_inconsistent' }
const err = (code: string, message: string) => ({ code, message })
const NOT_EDITOR = err('42501', 'not_trip_editor')
const MEMBER_HAS_FINANCE = err('P0001', 'member_has_finance')
const HOUSEHOLD_FULL = err('P0001', 'household_full')
const ROLE_CHANGE_NOT_ALLOWED = err('42501', 'role_change_not_allowed')
const MAX_CENTS = 1_000_000_000_000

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

interface Setup {
  owner: string
  editor: string
  viewer: string
  outsider: string
  trip: string
}

/** Viagem de 2027-01-10 a 2027-01-20 com owner, editor e viewer; outsider fora dela. */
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

interface ExpenseInput {
  paid_by: string
  amount_cents: number
  splits: unknown
  description?: string
  category?: string
  spent_on?: string
  split_mode?: 'equal' | 'by_amount' | 'by_share'
}

async function createExpense(userId: string, tripId: string, input: ExpenseInput): Promise<string> {
  const rows = await queryAs<{ id: string }>(
    db,
    userId,
    'select public.create_expense($1, $2, $3, $4, $5, $6, $7, $8::jsonb) as id',
    [
      tripId,
      input.paid_by,
      input.amount_cents,
      input.description ?? 'Jantar',
      input.category ?? 'alimentacao',
      input.spent_on ?? '2027-01-12',
      input.split_mode ?? 'by_amount',
      JSON.stringify(input.splits),
    ],
  )
  const id = rows[0]?.id
  if (id === undefined) throw new Error('create_expense não devolveu id')
  return id
}

function updateExpense(userId: string, expenseId: string, input: ExpenseInput) {
  return queryAs<{ id: string }>(
    db,
    userId,
    'select public.update_expense($1, $2, $3, $4, $5, $6, $7, $8::jsonb) as id',
    [
      expenseId,
      input.paid_by,
      input.amount_cents,
      input.description ?? 'Jantar',
      input.category ?? 'alimentacao',
      input.spent_on ?? '2027-01-12',
      input.split_mode ?? 'by_amount',
      JSON.stringify(input.splits),
    ],
  )
}

/** prosrc da função, sem comentários `--`, em minúsculas e com espaços normalizados. */
async function functionSource(signature: string): Promise<string> {
  const [def] = await superSelect<{ src: string }>(
    'select prosrc as src from pg_proc where oid = $1::regprocedure',
    [signature],
  )
  if (def === undefined) throw new Error(`função não encontrada: ${signature}`)
  return def.src
    .replace(/--[^\n]*/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

function splitsOf(expenseId: string) {
  return superSelect<{ user_id: string; amount_cents: string; shares: number | null }>(
    `select user_id, amount_cents::text as amount_cents, shares
       from public.expense_splits where expense_id = $1 order by amount_cents desc, user_id`,
    [expenseId],
  )
}

function insertSettlement(
  userId: string,
  values: {
    trip: string
    from: string
    to: string
    amount: number
    paid_at?: string
    note?: string | null
  },
) {
  return queryAs<{ id: string }>(
    db,
    userId,
    `insert into public.settlements (trip_id, from_user_id, to_user_id, amount_cents, paid_at, note)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [
      values.trip,
      values.from,
      values.to,
      values.amount,
      values.paid_at ?? '2027-01-21',
      values.note ?? null,
    ],
  )
}

const removeMember = (actor: string, trip: string, user: string) =>
  mutateAs(db, actor, 'delete from public.trip_members where trip_id = $1 and user_id = $2', [
    trip,
    user,
  ])

describe('create_expense', () => {
  it('equal: R$ 100,00 entre 3 pessoas (resto de 1 centavo) é aceito', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const id = await createExpense(editor, trip, {
      paid_by: owner,
      amount_cents: 10000,
      split_mode: 'equal',
      description: '  Mercado  ',
      splits: [
        { user_id: owner, amount_cents: 3334 },
        { user_id: editor, amount_cents: 3333 },
        { user_id: viewer, amount_cents: 3333 },
      ],
    })
    const rows = await superSelect<Record<string, unknown>>(
      `select trip_id, paid_by, amount_cents::text as amount_cents, description, category,
              spent_on::text as spent_on, split_mode, created_by
         from public.expenses where id = $1`,
      [id],
    )
    expect(rows).toEqual([
      {
        trip_id: trip,
        paid_by: owner,
        amount_cents: '10000',
        description: 'Mercado',
        category: 'alimentacao',
        spent_on: '2027-01-12',
        split_mode: 'equal',
        created_by: editor,
      },
    ])
    expect((await splitsOf(id)).map((s) => s.amount_cents)).toEqual(['3334', '3333', '3333'])
  })

  it('by_amount: valores livres, inclusive parte 0', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const id = await createExpense(owner, trip, {
      paid_by: editor,
      amount_cents: 5000,
      split_mode: 'by_amount',
      splits: [
        { user_id: owner, amount_cents: 4000 },
        { user_id: viewer, amount_cents: 1000 },
        { user_id: editor, amount_cents: 0 },
      ],
    })
    expect(await splitsOf(id)).toHaveLength(3)
  })

  it('by_share: casal (2 cotas, 1 por pessoa) + 1 pessoa, com shares guardados', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const id = await createExpense(owner, trip, {
      paid_by: viewer,
      amount_cents: 30000,
      split_mode: 'by_share',
      splits: [
        { user_id: owner, amount_cents: 10000, shares: 1 },
        { user_id: editor, amount_cents: 10000, shares: 1 },
        { user_id: viewer, amount_cents: 10000, shares: 1 },
      ],
    })
    expect((await splitsOf(id)).every((s) => s.shares === 1)).toBe(true)
  })

  it('soma das partes ≠ total é recusada', async () => {
    const { owner, editor, trip } = await setup()
    await expect(
      createExpense(owner, trip, {
        paid_by: owner,
        amount_cents: 1000,
        splits: [
          { user_id: owner, amount_cents: 500 },
          { user_id: editor, amount_cents: 499 },
        ],
      }),
    ).rejects.toMatchObject(err('P0001', 'split_sum_mismatch'))
    expect(
      await superSelect('select 1 from public.expenses where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })

  it('equal com partes diferindo mais de 1 centavo é recusada', async () => {
    const { owner, editor, trip } = await setup()
    await expect(
      createExpense(owner, trip, {
        paid_by: owner,
        amount_cents: 1000,
        split_mode: 'equal',
        splits: [
          { user_id: owner, amount_cents: 502 },
          { user_id: editor, amount_cents: 498 },
        ],
      }),
    ).rejects.toMatchObject(err('P0001', 'split_not_equal'))
  })

  it('participante não membro é recusado', async () => {
    const { owner, outsider, trip } = await setup()
    await expect(
      createExpense(owner, trip, {
        paid_by: owner,
        amount_cents: 1000,
        splits: [
          { user_id: owner, amount_cents: 500 },
          { user_id: outsider, amount_cents: 500 },
        ],
      }),
    ).rejects.toMatchObject(err('P0001', 'split_user_not_member'))
  })

  it('paid_by não membro é recusado', async () => {
    const { owner, outsider, trip } = await setup()
    await expect(
      createExpense(owner, trip, {
        paid_by: outsider,
        amount_cents: 1000,
        splits: [{ user_id: owner, amount_cents: 1000 }],
      }),
    ).rejects.toMatchObject(err('P0001', 'paid_by_not_member'))
  })

  it('user_id duplicado nas partes é recusado', async () => {
    const { owner, trip } = await setup()
    await expect(
      createExpense(owner, trip, {
        paid_by: owner,
        amount_cents: 1000,
        splits: [
          { user_id: owner, amount_cents: 500 },
          { user_id: owner, amount_cents: 500 },
        ],
      }),
    ).rejects.toMatchObject(err('22023', 'duplicate_split_user'))
  })

  it('regras de shares: by_share exige shares > 0; outros modos exigem shares nulo', async () => {
    const { owner, editor, trip } = await setup()
    const base = { paid_by: owner, amount_cents: 1000 }
    for (const shares of [null, 0, -1]) {
      await expect(
        createExpense(owner, trip, {
          ...base,
          split_mode: 'by_share',
          splits: [
            { user_id: owner, amount_cents: 500, shares: 1 },
            { user_id: editor, amount_cents: 500, shares },
          ],
        }),
      ).rejects.toMatchObject(err('22023', 'invalid_split_shares'))
    }
    await expect(
      createExpense(owner, trip, {
        ...base,
        split_mode: 'by_amount',
        splits: [{ user_id: owner, amount_cents: 1000, shares: 2 }],
      }),
    ).rejects.toMatchObject(err('22023', 'invalid_split_shares'))
  })

  it('valida valor, descrição, categoria, data e formato das partes', async () => {
    const { owner, trip } = await setup()
    const ok: ExpenseInput = {
      paid_by: owner,
      amount_cents: 1000,
      splits: [{ user_id: owner, amount_cents: 1000 }],
    }
    const cases: [Partial<ExpenseInput>, string][] = [
      [{ amount_cents: 0, splits: [{ user_id: owner, amount_cents: 0 }] }, 'invalid_amount'],
      [{ amount_cents: -100 }, 'invalid_amount'],
      [{ amount_cents: 1000000000001 }, 'invalid_amount'],
      [{ description: '   ' }, 'invalid_description'],
      [{ description: 'x'.repeat(201) }, 'invalid_description'],
      [{ category: 'festa' }, 'invalid_category'],
      // Viagem de 2027-01-10 a 2027-01-20: janela de 2026-01-10 a 2028-01-20.
      [{ spent_on: '2026-01-09' }, 'invalid_spent_on'],
      [{ spent_on: '2028-01-21' }, 'invalid_spent_on'],
      [{ splits: [] }, 'invalid_splits'],
      [{ splits: {} }, 'invalid_splits'],
      [{ splits: [{ user_id: 'abc', amount_cents: 1000 }] }, 'invalid_splits'],
      [{ splits: [{ user_id: owner, amount_cents: 10.5 }] }, 'invalid_splits'],
      [{ splits: [{ user_id: owner, amount_cents: '1000' }] }, 'invalid_splits'],
      [{ splits: [{ user_id: owner, amount_cents: 1000, extra: true }] }, 'invalid_splits'],
      [
        {
          splits: [
            { user_id: owner, amount_cents: 1100 },
            { user_id: crypto.randomUUID(), amount_cents: -100 },
          ],
        },
        'invalid_split_amount',
      ],
    ]
    for (const [override, message] of cases) {
      await expect(createExpense(owner, trip, { ...ok, ...override })).rejects.toMatchObject(
        err('22023', message),
      )
    }
    // Bordas da janela de datas são aceitas.
    await expect(createExpense(owner, trip, { ...ok, spent_on: '2026-01-10' })).resolves.toEqual(
      expect.any(String),
    )
    await expect(createExpense(owner, trip, { ...ok, spent_on: '2028-01-20' })).resolves.toEqual(
      expect.any(String),
    )
  })

  it('viewer e não membro não criam despesa (mesmo erro)', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    for (const user of [viewer, outsider]) {
      await expect(
        createExpense(user, trip, {
          paid_by: user === viewer ? viewer : owner,
          amount_cents: 1000,
          splits: [{ user_id: owner, amount_cents: 1000 }],
        }),
      ).rejects.toMatchObject(NOT_EDITOR)
    }
  })

  it('sem sessão: not_authenticated', async () => {
    const { owner, trip } = await setup()
    await expect(
      asUser(db, '', (tx) =>
        tx.query(
          "select public.create_expense($1, $2, 1000, 'x', 'outros', '2027-01-12', 'by_amount', '[]')",
          [trip, owner],
        ),
      ),
    ).rejects.toMatchObject(err('42501', 'not_authenticated'))
  })
})

describe('leitura', () => {
  it('membros (inclusive viewer) leem despesas, partes, núcleos e acertos; não membro não lê nada', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    const expense = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 1000,
      splits: [
        { user_id: owner, amount_cents: 500 },
        { user_id: viewer, amount_cents: 500 },
      ],
    })
    await insertSettlement(viewer, { trip, from: viewer, to: owner, amount: 500 })
    await mutateAs(
      db,
      editor,
      "insert into public.trip_households (trip_id, name, kind) values ($1, 'Casal', 'couple')",
      [trip],
    )

    const reads = [
      ['select id from public.expenses where trip_id = $1', 1],
      ['select user_id from public.expense_splits where trip_id = $1', 2],
      ['select id from public.trip_households where trip_id = $1', 1],
      ['select id from public.settlements where trip_id = $1', 1],
    ] as const
    for (const user of [owner, editor, viewer]) {
      for (const [sql, count] of reads) {
        expect(await queryAs(db, user, sql, [trip])).toHaveLength(count)
      }
    }
    for (const [sql] of reads) {
      expect(await queryAs(db, outsider, sql, [trip])).toHaveLength(0)
    }
    for (const table of ['expenses', 'expense_splits', 'trip_households', 'settlements']) {
      expect(await queryAs(db, outsider, `select * from public.${table}`)).toHaveLength(0)
    }
    expect(
      await queryAs(db, outsider, 'select 1 from public.expense_splits where expense_id = $1', [
        expense,
      ]),
    ).toHaveLength(0)
  })
})

describe('escrita direta em expenses/expense_splits', () => {
  it('INSERT e UPDATE diretos são negados (sem GRANT), até para o owner', async () => {
    const { owner, trip } = await setup()
    const expense = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 1000,
      splits: [{ user_id: owner, amount_cents: 1000 }],
    })
    const attempts: [string, unknown[]][] = [
      [
        `insert into public.expenses (trip_id, paid_by, amount_cents, description, category, spent_on, split_mode)
         values ($1, $2, 1000, 'x', 'outros', '2027-01-12', 'by_amount')`,
        [trip, owner],
      ],
      ['update public.expenses set amount_cents = 1 where id = $1', [expense]],
      ['update public.expenses set description = $2 where id = $1', [expense, 'Nova']],
      [
        `insert into public.expense_splits (expense_id, trip_id, user_id, amount_cents)
         values ($1, $2, $3, 1)`,
        [expense, trip, owner],
      ],
      ['update public.expense_splits set amount_cents = 1 where expense_id = $1', [expense]],
      ['delete from public.expense_splits where expense_id = $1', [expense]],
      ['truncate public.expenses cascade', []],
    ]
    for (const [sql, params] of attempts) {
      await expect(mutateAs(db, owner, sql, params)).rejects.toMatchObject(PERMISSION_DENIED)
    }
    const privileges = await superSelect(
      `select t,
              has_table_privilege('authenticated', t, 'insert') as ins,
              has_any_column_privilege('authenticated', t, 'insert') as col_ins,
              has_table_privilege('authenticated', t, 'update') as upd,
              has_any_column_privilege('authenticated', t, 'update') as col_upd
         from unnest(array['public.expenses', 'public.expense_splits']) t`,
    )
    expect(privileges).toEqual([
      { t: 'public.expenses', ins: false, col_ins: false, upd: false, col_upd: false },
      { t: 'public.expense_splits', ins: false, col_ins: false, upd: false, col_upd: false },
    ])
  })
})

describe('update_expense', () => {
  it('substitui todas as partes atomicamente', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const id = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 1000,
      splits: [
        { user_id: owner, amount_cents: 500 },
        { user_id: editor, amount_cents: 500 },
      ],
    })
    const result = await updateExpense(editor, id, {
      paid_by: viewer,
      amount_cents: 900,
      split_mode: 'by_share',
      category: 'transporte',
      description: 'Táxi',
      spent_on: '2027-01-15',
      splits: [
        { user_id: viewer, amount_cents: 600, shares: 2 },
        { user_id: owner, amount_cents: 300, shares: 1 },
      ],
    })
    expect(result).toEqual([{ id }])
    expect(await splitsOf(id)).toEqual([
      { user_id: viewer, amount_cents: '600', shares: 2 },
      { user_id: owner, amount_cents: '300', shares: 1 },
    ])
    expect(
      await superSelect(
        `select paid_by, amount_cents::text as amount, category, description, split_mode
           from public.expenses where id = $1`,
        [id],
      ),
    ).toEqual([
      {
        paid_by: viewer,
        amount: '900',
        category: 'transporte',
        description: 'Táxi',
        split_mode: 'by_share',
      },
    ])
  })

  it('falha de validação não altera nada (nem despesa nem partes)', async () => {
    const { owner, editor, outsider, trip } = await setup()
    const id = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 1000,
      splits: [
        { user_id: owner, amount_cents: 500 },
        { user_id: editor, amount_cents: 500 },
      ],
    })
    await expect(
      updateExpense(owner, id, {
        paid_by: owner,
        amount_cents: 2000,
        splits: [
          { user_id: owner, amount_cents: 1000 },
          { user_id: outsider, amount_cents: 1000 },
        ],
      }),
    ).rejects.toMatchObject(err('P0001', 'split_user_not_member'))
    expect((await splitsOf(id)).map((s) => s.user_id).sort()).toEqual([owner, editor].sort())
    expect(
      await superSelect('select amount_cents::text as a from public.expenses where id = $1', [id]),
    ).toEqual([{ a: '1000' }])
  })

  it('viewer recebe not_trip_editor; não membro e id inexistente recebem expense_not_found', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    const id = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 1000,
      splits: [{ user_id: owner, amount_cents: 1000 }],
    })
    const input: ExpenseInput = {
      paid_by: owner,
      amount_cents: 1,
      splits: [{ user_id: owner, amount_cents: 1 }],
    }
    await expect(updateExpense(viewer, id, input)).rejects.toMatchObject(NOT_EDITOR)
    await expect(updateExpense(outsider, id, input)).rejects.toMatchObject(
      err('P0001', 'expense_not_found'),
    )
    await expect(updateExpense(owner, crypto.randomUUID(), input)).rejects.toMatchObject(
      err('P0001', 'expense_not_found'),
    )
  })

  it('ordem das travas: checa papel sem lock, trava a despesa e recheca o papel com FOR SHARE', async () => {
    // Sem duas conexões no PGlite, a ordem é conferida no código-fonte da função. Comentários
    // são removidos e espaços normalizados; aliases de tabela não importam (`\w+`).
    const src = await functionSource(
      'public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, integer)',
    )
    const join = src.search(/join public\.trip_members \w+ on \w+\.trip_id = \w+\.trip_id/)
    const notFound = src.indexOf("message = 'expense_not_found'")
    const firstNotEditor = src.indexOf("message = 'not_trip_editor'")
    const expenseLock = src.search(
      /from public\.expenses \w+ where \w+\.id = p_expense_id for update;/,
    )
    const memberLock = src.search(
      /from public\.trip_members \w+ where [^;]*\.role in \('owner', 'editor'\) for share;/,
    )
    const lastNotEditor = src.lastIndexOf("message = 'not_trip_editor'")
    const validate = src.indexOf('private.validate_expense(')
    expect(join).toBeGreaterThan(-1)
    expect(notFound).toBeGreaterThan(join)
    expect(firstNotEditor).toBeGreaterThan(notFound)
    expect(expenseLock).toBeGreaterThan(firstNotEditor)
    expect(memberLock).toBeGreaterThan(expenseLock)
    expect(lastNotEditor).toBeGreaterThan(memberLock)
    expect(validate).toBeGreaterThan(lastNotEditor)
    // A consulta inicial (pertencimento e papel) não trava nada.
    expect(src.slice(0, firstNotEditor)).not.toMatch(
      /\bfor (update|no key update|share|key share)\b/,
    )
    expect(src.match(/\bfor update\b/g)).toHaveLength(1)
    expect(src.match(/\bfor share\b/g)).toHaveLength(1)
  })

  it('create_expense trava a linha do autor em trip_members (FOR SHARE) ao checar o papel', async () => {
    const src = await functionSource(
      'public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, uuid, integer)',
    )
    const memberLock = src.search(
      /from public\.trip_members \w+ where [^;]*\.user_id = v_uid [^;]*\.role in \('owner', 'editor'\) for share;/,
    )
    const notEditor = src.indexOf("message = 'not_trip_editor'")
    const insert = src.indexOf('insert into public.expenses')
    expect(memberLock).toBeGreaterThan(-1)
    expect(notEditor).toBeGreaterThan(memberLock)
    expect(insert).toBeGreaterThan(notEditor)
    expect(src.match(/\bfor share\b/g)).toHaveLength(1)
  })

  it('created_by e updated_by: iguais no create; updated_by muda no update', async () => {
    const { owner, editor, trip } = await setup()
    const id = await createExpense(editor, trip, {
      paid_by: owner,
      amount_cents: 1000,
      splits: [{ user_id: owner, amount_cents: 1000 }],
    })
    const authors = () =>
      superSelect('select created_by, updated_by from public.expenses where id = $1', [id])
    expect(await authors()).toEqual([{ created_by: editor, updated_by: editor }])
    await updateExpense(owner, id, {
      paid_by: owner,
      amount_cents: 900,
      splits: [{ user_id: owner, amount_cents: 900 }],
    })
    expect(await authors()).toEqual([{ created_by: editor, updated_by: owner }])
  })

  it('mudar paid_by para quem não é mais membro é recusado', async () => {
    const { owner, editor, trip } = await setup()
    const former = await signUp(db, 'former')
    await addMember(db, owner, trip, former, 'viewer')
    const id = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 1000,
      splits: [{ user_id: editor, amount_cents: 1000 }],
    })
    // former não tem movimentação, então pode sair.
    expect(await removeMember(former, trip, former)).toBe(1)
    await expect(
      updateExpense(owner, id, {
        paid_by: former,
        amount_cents: 1000,
        splits: [{ user_id: editor, amount_cents: 1000 }],
      }),
    ).rejects.toMatchObject(err('P0001', 'paid_by_not_member'))
    expect(await superSelect('select paid_by from public.expenses where id = $1', [id])).toEqual([
      { paid_by: owner },
    ])
  })

  it('viewer pode ser quem pagou (create e update)', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const id = await createExpense(editor, trip, {
      paid_by: viewer,
      amount_cents: 1000,
      splits: [{ user_id: owner, amount_cents: 1000 }],
    })
    await updateExpense(owner, id, {
      paid_by: viewer,
      amount_cents: 2000,
      splits: [{ user_id: editor, amount_cents: 2000 }],
    })
    expect(await superSelect('select paid_by from public.expenses where id = $1', [id])).toEqual([
      { paid_by: viewer },
    ])
  })
})

describe('constraint trigger deferred (soma das partes = total no commit)', () => {
  async function insertRawExpense(tx: { query: PGlite['query'] }, trip: string, paidBy: string) {
    const rows = await tx.query<{ id: string }>(
      `insert into public.expenses (trip_id, paid_by, amount_cents, description, category, spent_on, split_mode)
       values ($1, $2, 1000, 'Direto', 'outros', '2027-01-12', 'by_amount') returning id`,
      [trip, paidBy],
    )
    const id = rows.rows[0]?.id
    if (id === undefined) throw new Error('insert falhou')
    return id
  }

  it('superuser numa transação: soma errada falha no commit e nada fica gravado', async () => {
    const { owner, trip } = await setup()
    await expect(
      db.transaction(async (tx) => {
        const id = await insertRawExpense(tx, trip, owner)
        await tx.query(
          'insert into public.expense_splits (expense_id, trip_id, user_id, amount_cents) values ($1, $2, $3, 999)',
          [id, trip, owner],
        )
      }),
    ).rejects.toMatchObject(INCONSISTENT)
    expect(
      await superSelect("select 1 from public.expenses where description = 'Direto'"),
    ).toHaveLength(0)
  })

  it('despesa sem nenhuma parte falha no commit', async () => {
    const { owner, trip } = await setup()
    await expect(
      db.transaction(async (tx) => {
        await insertRawExpense(tx, trip, owner)
      }),
    ).rejects.toMatchObject(INCONSISTENT)
  })

  it('estado intermediário inconsistente é tolerado se corrigido antes do commit', async () => {
    const { owner, editor, trip } = await setup()
    await db.transaction(async (tx) => {
      const id = await insertRawExpense(tx, trip, owner)
      await tx.query(
        'insert into public.expense_splits (expense_id, trip_id, user_id, amount_cents) values ($1, $2, $3, 400)',
        [id, trip, owner],
      )
      await tx.query(
        'insert into public.expense_splits (expense_id, trip_id, user_id, amount_cents) values ($1, $2, $3, 600)',
        [id, trip, editor],
      )
    })
    expect(
      await superSelect("select 1 from public.expenses where description = 'Direto'"),
    ).toHaveLength(1)
  })

  it('alterar só o total, só uma parte, apagar uma parte ou shares incoerentes falham', async () => {
    const { owner, editor, trip } = await setup()
    const id = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 1000,
      splits: [
        { user_id: owner, amount_cents: 500 },
        { user_id: editor, amount_cents: 500 },
      ],
    })
    for (const [sql, params] of [
      ['update public.expenses set amount_cents = 1200 where id = $1', [id]],
      [
        'update public.expense_splits set amount_cents = 1 where expense_id = $1 and user_id = $2',
        [id, owner],
      ],
      ['delete from public.expense_splits where expense_id = $1 and user_id = $2', [id, owner]],
      ['update public.expense_splits set shares = 1 where expense_id = $1', [id]],
      ["update public.expenses set split_mode = 'by_share' where id = $1", [id]],
    ] as const) {
      await expect(db.query(sql, [...params])).rejects.toMatchObject(INCONSISTENT)
    }
    expect((await splitsOf(id)).map((s) => s.amount_cents)).toEqual(['500', '500'])
  })

  it('parte apontando para outra viagem é recusada pela FK composta', async () => {
    const { owner, trip } = await setup()
    const other = await createTrip(db, owner)
    const id = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 1000,
      splits: [{ user_id: owner, amount_cents: 1000 }],
    })
    await expect(
      db.query('update public.expense_splits set trip_id = $1 where expense_id = $2', [other, id]),
    ).rejects.toMatchObject(FK_VIOLATION)
  })
})

describe('DELETE de despesa', () => {
  it('editor apaga (partes vão em cascata); viewer e não membro não apagam', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    const id = await createExpense(owner, trip, {
      paid_by: viewer,
      amount_cents: 1000,
      splits: [
        { user_id: owner, amount_cents: 500 },
        { user_id: viewer, amount_cents: 500 },
      ],
    })
    const del = 'delete from public.expenses where id = $1'
    expect(await mutateAs(db, viewer, del, [id])).toBe(0)
    expect(await mutateAs(db, outsider, del, [id])).toBe(0)
    expect(await mutateAs(db, editor, del, [id])).toBe(1)
    expect(await splitsOf(id)).toHaveLength(0)
  })
})

describe('settlements', () => {
  it('from_user (até viewer) registra o próprio pagamento; owner/editor registram de terceiros', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const rows = await insertSettlement(viewer, {
      trip,
      from: viewer,
      to: owner,
      amount: 2500,
      note: 'Pix',
    })
    expect(rows).toHaveLength(1)
    expect(
      await superSelect('select created_by from public.settlements where id = $1', [rows[0]?.id]),
    ).toEqual([{ created_by: viewer }])
    await expect(
      insertSettlement(editor, { trip, from: owner, to: viewer, amount: 100 }),
    ).resolves.toHaveLength(1)
  })

  it('viewer não registra acerto de terceiros', async () => {
    const { owner, editor, viewer, trip } = await setup()
    await expect(
      insertSettlement(viewer, { trip, from: editor, to: owner, amount: 100 }),
    ).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('from = to e valor ≤ 0 são recusados', async () => {
    const { owner, viewer, trip } = await setup()
    await expect(
      insertSettlement(owner, { trip, from: owner, to: owner, amount: 100 }),
    ).rejects.toMatchObject(CHECK_VIOLATION)
    for (const amount of [0, -100]) {
      await expect(
        insertSettlement(owner, { trip, from: viewer, to: owner, amount }),
      ).rejects.toMatchObject(CHECK_VIOLATION)
    }
  })

  it('from/to não membros, não membro registrando e created_by forjado são recusados', async () => {
    const { owner, viewer, outsider, trip } = await setup()
    await expect(
      insertSettlement(owner, { trip, from: outsider, to: owner, amount: 100 }),
    ).rejects.toMatchObject(RLS_VIOLATION)
    await expect(
      insertSettlement(owner, { trip, from: owner, to: outsider, amount: 100 }),
    ).rejects.toMatchObject(RLS_VIOLATION)
    await expect(
      insertSettlement(outsider, { trip, from: outsider, to: owner, amount: 100 }),
    ).rejects.toMatchObject(RLS_VIOLATION)
    await expect(
      mutateAs(
        db,
        viewer,
        `insert into public.settlements (trip_id, from_user_id, to_user_id, amount_cents, created_by)
         values ($1, $2, $3, 100, $3)`,
        [trip, viewer, owner],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })

  it('paid_at fora da janela da viagem é recusado', async () => {
    const { owner, viewer, trip } = await setup()
    await expect(
      insertSettlement(viewer, {
        trip,
        from: viewer,
        to: owner,
        amount: 100,
        paid_at: '2030-01-01',
      }),
    ).rejects.toMatchObject(err('22023', 'invalid_paid_at'))
  })

  it('sem UPDATE; DELETE por owner/editor ou por quem criou', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const [byViewer] = await insertSettlement(viewer, {
      trip,
      from: viewer,
      to: owner,
      amount: 100,
    })
    const [byEditor] = await insertSettlement(editor, {
      trip,
      from: viewer,
      to: editor,
      amount: 200,
    })
    const [another] = await insertSettlement(owner, { trip, from: editor, to: owner, amount: 300 })
    await expect(
      mutateAs(db, owner, 'update public.settlements set amount_cents = 1 where id = $1', [
        byViewer?.id,
      ]),
    ).rejects.toMatchObject(PERMISSION_DENIED)

    const del = 'delete from public.settlements where id = $1'
    // Viewer não apaga o que não criou (mesmo sendo o from do acerto do editor).
    expect(await mutateAs(db, viewer, del, [byEditor?.id])).toBe(0)
    expect(await mutateAs(db, viewer, del, [byViewer?.id])).toBe(1)
    expect(await mutateAs(db, editor, del, [another?.id])).toBe(1)
    expect(await mutateAs(db, owner, del, [byEditor?.id])).toBe(1)
  })

  it('quem RECEBE (mesmo viewer) apaga o acerto para contestar; terceiro não', async () => {
    const { owner, viewer, trip } = await setup()
    const y = await signUp(db, 'y')
    const third = await signUp(db, 'third')
    await addMember(db, owner, trip, y, 'viewer')
    await addMember(db, owner, trip, third, 'viewer')
    const [row] = await insertSettlement(viewer, { trip, from: viewer, to: y, amount: 700 })
    const del = 'delete from public.settlements where id = $1'
    expect(await mutateAs(db, third, del, [row?.id])).toBe(0)
    expect(
      await superSelect('select 1 from public.settlements where id = $1', [row?.id]),
    ).toHaveLength(1)
    expect(await mutateAs(db, y, del, [row?.id])).toBe(1)
    expect(
      await superSelect('select 1 from public.settlements where id = $1', [row?.id]),
    ).toHaveLength(0)
  })

  it('limite de valor: 10^12 aceito, 10^12 + 1 recusado', async () => {
    const { owner, viewer, trip } = await setup()
    await expect(
      insertSettlement(viewer, { trip, from: viewer, to: owner, amount: MAX_CENTS }),
    ).resolves.toHaveLength(1)
    await expect(
      insertSettlement(viewer, { trip, from: viewer, to: owner, amount: MAX_CENTS + 1 }),
    ).rejects.toMatchObject(CHECK_VIOLATION)
  })
})

describe('limites de create_expense', () => {
  it('total e parte de exatamente 10^12 são aceitos', async () => {
    const { owner, trip } = await setup()
    const id = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: MAX_CENTS,
      splits: [{ user_id: owner, amount_cents: MAX_CENTS }],
    })
    expect((await splitsOf(id)).map((s) => s.amount_cents)).toEqual([String(MAX_CENTS)])
  })

  it('total de 10^12 + 1 (com partes somando o mesmo) é recusado no create e no update', async () => {
    const { owner, editor, trip } = await setup()
    const over: ExpenseInput = {
      paid_by: owner,
      amount_cents: MAX_CENTS + 1,
      splits: [
        { user_id: owner, amount_cents: MAX_CENTS },
        { user_id: editor, amount_cents: 1 },
      ],
    }
    await expect(createExpense(owner, trip, over)).rejects.toMatchObject(
      err('22023', 'invalid_amount'),
    )
    const id = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: MAX_CENTS,
      splits: [{ user_id: owner, amount_cents: MAX_CENTS }],
    })
    await expect(updateExpense(owner, id, over)).rejects.toMatchObject(
      err('22023', 'invalid_amount'),
    )
    expect(
      await superSelect('select amount_cents::text as a from public.expenses where id = $1', [id]),
    ).toEqual([{ a: String(MAX_CENTS) }])
  })

  it('parte acima de 10^12 é recusada mesmo como superuser (CHECK da tabela)', async () => {
    const { owner, trip } = await setup()
    const id = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 1,
      splits: [{ user_id: owner, amount_cents: 1 }],
    })
    await expect(
      db.query('update public.expense_splits set amount_cents = $1 where expense_id = $2', [
        MAX_CENTS + 1,
        id,
      ]),
    ).rejects.toMatchObject(CHECK_VIOLATION)
    await expect(
      db.query('update public.expenses set amount_cents = $1 where id = $2', [MAX_CENTS + 1, id]),
    ).rejects.toMatchObject(CHECK_VIOLATION)
  })

  it('shares 1000 aceito; 1001 recusado', async () => {
    const { owner, editor, trip } = await setup()
    const input = (shares: number): ExpenseInput => ({
      paid_by: owner,
      amount_cents: 1001,
      split_mode: 'by_share',
      splits: [
        { user_id: owner, amount_cents: 1000, shares },
        { user_id: editor, amount_cents: 1, shares: 1 },
      ],
    })
    await expect(createExpense(owner, trip, input(1000))).resolves.toEqual(expect.any(String))
    await expect(createExpense(owner, trip, input(1001))).rejects.toMatchObject(
      err('22023', 'invalid_split_shares'),
    )
  })

  it('100 partes aceitas; 101 recusadas (invalid_splits)', async () => {
    const owner = await signUp(db, 'owner')
    const trip = await createTrip(db, owner)
    // 100 membros extras inseridos como superuser (o convite é testado em invites.test.ts).
    const extra = await superSelect<{ id: string }>(
      `insert into auth.users (email)
       select 'bulk-' || gen_random_uuid() || '@example.test' from generate_series(1, 100)
       returning id`,
    )
    await db.query(
      `insert into public.trip_members (trip_id, user_id, role)
       select $1, u, 'viewer' from unnest($2::uuid[]) u`,
      [trip, extra.map((r) => r.id)],
    )
    const everyone = [owner, ...extra.map((r) => r.id)]
    expect(everyone).toHaveLength(101)
    const splits = (users: string[]) => users.map((u) => ({ user_id: u, amount_cents: 1 }))

    const id = await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 100,
      split_mode: 'equal',
      splits: splits(everyone.slice(0, 100)),
    })
    expect(await splitsOf(id)).toHaveLength(100)
    await expect(
      createExpense(owner, trip, {
        paid_by: owner,
        amount_cents: 101,
        split_mode: 'equal',
        splits: splits(everyone),
      }),
    ).rejects.toMatchObject(err('22023', 'invalid_splits'))
  })
})

describe('núcleos (trip_households) e trip_members.household_id', () => {
  async function createHousehold(user: string, trip: string, name: string, kind: string) {
    const rows = await queryAs<{ id: string }>(
      db,
      user,
      'insert into public.trip_households (trip_id, name, kind) values ($1, $2, $3) returning id',
      [trip, name, kind],
    )
    const id = rows[0]?.id
    if (id === undefined) throw new Error('household não criado')
    return id
  }
  const setHousehold = (actor: string, trip: string, user: string, household: string | null) =>
    mutateAs(
      db,
      actor,
      'update public.trip_members set household_id = $1 where trip_id = $2 and user_id = $3',
      [household, trip, user],
    )
  const householdOf = async (trip: string, user: string) =>
    (
      await superSelect<{ household_id: string | null }>(
        'select household_id from public.trip_members where trip_id = $1 and user_id = $2',
        [trip, user],
      )
    )[0]?.household_id

  it('owner/editor criam, renomeiam e apagam; viewer e não membro não', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()
    const id = await createHousehold(editor, trip, 'Casal Silva', 'couple')
    await expect(createHousehold(viewer, trip, 'Família', 'family')).rejects.toMatchObject(
      RLS_VIOLATION,
    )
    await expect(createHousehold(outsider, trip, 'Família', 'family')).rejects.toMatchObject(
      RLS_VIOLATION,
    )
    const rename = "update public.trip_households set name = 'Renomeado' where id = $1"
    expect(await mutateAs(db, viewer, rename, [id])).toBe(0)
    expect(await mutateAs(db, owner, rename, [id])).toBe(1)
    await expect(
      mutateAs(
        db,
        owner,
        'update public.trip_households set trip_id = gen_random_uuid() where id = $1',
        [id],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    expect(
      await mutateAs(db, viewer, 'delete from public.trip_households where id = $1', [id]),
    ).toBe(0)
    expect(
      await mutateAs(db, editor, 'delete from public.trip_households where id = $1', [id]),
    ).toBe(1)
  })

  it('owner/editor definem household_id (inclusive na linha do owner e na própria)', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const couple = await createHousehold(owner, trip, 'Casal', 'couple')
    expect(await setHousehold(editor, trip, owner, couple)).toBe(1)
    expect(await setHousehold(editor, trip, editor, couple)).toBe(1)
    expect(await householdOf(trip, owner)).toBe(couple)
    expect(await setHousehold(owner, trip, editor, null)).toBe(1)
    expect(await setHousehold(owner, trip, viewer, couple)).toBe(1)
  })

  it('viewer não altera household_id (nem o próprio)', async () => {
    const { owner, viewer, trip } = await setup()
    const family = await createHousehold(owner, trip, 'Família', 'family')
    expect(await setHousehold(viewer, trip, viewer, family)).toBe(0)
    expect(await setHousehold(viewer, trip, owner, family)).toBe(0)
    expect(await householdOf(trip, viewer)).toBeNull()
  })

  it('pelo caminho do núcleo, owner/editor não mudam role (sem escalonamento)', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const family = await createHousehold(owner, trip, 'Família', 'family')
    const both = `update public.trip_members set household_id = $1, role = $2
                   where trip_id = $3 and user_id = $4`
    // Editor tentando se promover, promover o viewer ou rebaixar o owner (com household_id
    // junto): o trigger de guarda recusa antes da RLS.
    for (const [target, role] of [
      [editor, 'owner'],
      [viewer, 'editor'],
      [owner, 'viewer'],
    ] as const) {
      await expect(mutateAs(db, editor, both, [family, role, trip, target])).rejects.toMatchObject(
        ROLE_CHANGE_NOT_ALLOWED,
      )
    }
    // Owner tentando virar outro owner ou se rebaixar junto com o núcleo.
    await expect(mutateAs(db, owner, both, [family, 'owner', trip, editor])).rejects.toMatchObject(
      RLS_VIOLATION,
    )
    await expect(mutateAs(db, owner, both, [family, 'editor', trip, owner])).rejects.toMatchObject(
      RLS_VIOLATION,
    )
    const roles = await superSelect<{ user_id: string; role: string; household_id: string | null }>(
      'select user_id, role, household_id from public.trip_members where trip_id = $1',
      [trip],
    )
    expect(Object.fromEntries(roles.map((r) => [r.user_id, [r.role, r.household_id]]))).toEqual({
      [owner]: ['owner', null],
      [editor]: ['editor', null],
      [viewer]: ['viewer', null],
    })
    // O caminho legítimo do owner (troca de role de não owner) continua funcionando.
    expect(
      await mutateAs(
        db,
        owner,
        "update public.trip_members set role = 'editor' where trip_id = $1 and user_id = $2",
        [trip, viewer],
      ),
    ).toBe(1)
  })

  it('trigger de guarda: editor não troca role só pela coluna role (nem o próprio)', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const setRole = 'update public.trip_members set role = $1 where trip_id = $2 and user_id = $3'
    for (const [target, role] of [
      [editor, 'viewer'],
      [editor, 'owner'],
      [viewer, 'editor'],
    ] as const) {
      await expect(mutateAs(db, editor, setRole, [role, trip, target])).rejects.toMatchObject(
        ROLE_CHANGE_NOT_ALLOWED,
      )
    }
    // Owner continua trocando o papel de não owners (com ou sem household_id junto).
    expect(await mutateAs(db, owner, setRole, ['editor', trip, viewer])).toBe(1)
    const family = await createHousehold(owner, trip, 'Família', 'family')
    expect(
      await mutateAs(
        db,
        owner,
        'update public.trip_members set role = $1, household_id = $2 where trip_id = $3 and user_id = $4',
        ['viewer', family, trip, editor],
      ),
    ).toBe(1)
    const roles = await superSelect<{ user_id: string; role: string }>(
      'select user_id, role from public.trip_members where trip_id = $1',
      [trip],
    )
    expect(Object.fromEntries(roles.map((r) => [r.user_id, r.role]))).toEqual({
      [owner]: 'owner',
      [editor]: 'viewer',
      [viewer]: 'editor',
    })
  })

  it('não membro não altera household_id em viagem alheia (0 linhas, estado inalterado)', async () => {
    const { owner, editor, outsider, trip } = await setup()
    const family = await createHousehold(owner, trip, 'Família', 'family')
    expect(await setHousehold(outsider, trip, editor, family)).toBe(0)
    expect(await setHousehold(outsider, trip, owner, null)).toBe(0)
    expect(await mutateAs(db, outsider, 'update public.trip_members set household_id = null')).toBe(
      0,
    )
    expect(await householdOf(trip, editor)).toBeNull()
  })

  it('owner da T2 e editor da T1 não troca role na T1', async () => {
    const { owner, editor, viewer, trip } = await setup()
    // editor vira owner de outra viagem: o papel de owner na T2 não vale na T1.
    const t2 = await createTrip(db, editor)
    expect(t2).toEqual(expect.any(String))
    await expect(
      mutateAs(
        db,
        editor,
        "update public.trip_members set role = 'editor' where trip_id = $1 and user_id = $2",
        [trip, viewer],
      ),
    ).rejects.toMatchObject(ROLE_CHANGE_NOT_ALLOWED)
    await expect(
      mutateAs(
        db,
        editor,
        "update public.trip_members set role = 'owner' where trip_id = $1 and user_id = $2",
        [trip, editor],
      ),
    ).rejects.toMatchObject(ROLE_CHANGE_NOT_ALLOWED)
    const roles = await superSelect<{ user_id: string; role: string }>(
      'select user_id, role from public.trip_members where trip_id = $1',
      [trip],
    )
    expect(Object.fromEntries(roles.map((r) => [r.user_id, r.role]))).toEqual({
      [owner]: 'owner',
      [editor]: 'editor',
      [viewer]: 'viewer',
    })
  })

  it('owner da T2 e editor da T1 não usa núcleo de uma viagem na outra', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const t2 = await createTrip(db, editor)
    const ownT2 = await createHousehold(editor, t2, 'Núcleo T2', 'family')
    const ownT1 = await createHousehold(editor, trip, 'Núcleo T1', 'family')
    // Núcleo da T2 em membros da T1 (inclusive a própria linha): FK composta recusa.
    for (const target of [viewer, owner, editor]) {
      await expect(setHousehold(editor, trip, target, ownT2)).rejects.toMatchObject(FK_VIOLATION)
    }
    // Núcleo da T1 na própria linha da T2.
    await expect(setHousehold(editor, t2, editor, ownT1)).rejects.toMatchObject(FK_VIOLATION)
    // Mover o núcleo da T1 para a T2 (ou o contrário): sem GRANT de UPDATE em trip_id.
    await expect(
      mutateAs(db, editor, 'update public.trip_households set trip_id = $1 where id = $2', [
        t2,
        ownT1,
      ]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    // Mover o membro de viagem para usar o núcleo da outra: sem GRANT de UPDATE em trip_id.
    await expect(
      mutateAs(
        db,
        editor,
        'update public.trip_members set trip_id = $1, household_id = $2 where trip_id = $3 and user_id = $4',
        [t2, ownT2, trip, viewer],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    for (const target of [owner, editor, viewer]) {
      expect(await householdOf(trip, target)).toBeNull()
    }
    expect(await householdOf(t2, editor)).toBeNull()
    // Caminho legítimo: núcleo da própria viagem funciona nas duas.
    expect(await setHousehold(editor, trip, viewer, ownT1)).toBe(1)
    expect(await setHousehold(editor, t2, editor, ownT2)).toBe(1)
  })

  it('núcleo de outra viagem não pode ser atribuído', async () => {
    const { owner, editor, trip } = await setup()
    const otherTrip = await createTrip(db, owner)
    const foreign = await createHousehold(owner, otherTrip, 'Outro', 'family')
    await expect(setHousehold(owner, trip, editor, foreign)).rejects.toMatchObject(FK_VIOLATION)
    expect(await householdOf(trip, editor)).toBeNull()
  })

  it('casal tem no máximo 2 membros; família não vira casal com 3', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const couple = await createHousehold(owner, trip, 'Casal', 'couple')
    expect(await setHousehold(owner, trip, owner, couple)).toBe(1)
    expect(await setHousehold(owner, trip, editor, couple)).toBe(1)
    await expect(setHousehold(owner, trip, viewer, couple)).rejects.toMatchObject(HOUSEHOLD_FULL)
    // Reatribuir quem já está no casal não conta duas vezes.
    expect(await setHousehold(owner, trip, editor, couple)).toBe(1)

    const family = await createHousehold(owner, trip, 'Família', 'family')
    for (const user of [owner, editor, viewer]) {
      expect(await setHousehold(owner, trip, user, family)).toBe(1)
    }
    await expect(
      mutateAs(db, owner, "update public.trip_households set kind = 'couple' where id = $1", [
        family,
      ]),
    ).rejects.toMatchObject(HOUSEHOLD_FULL)
  })

  it('nome duplicado na viagem é recusado; apagar o núcleo zera household_id dos membros', async () => {
    const { owner, editor, trip } = await setup()
    const id = await createHousehold(owner, trip, 'Casal', 'couple')
    await expect(createHousehold(owner, trip, ' casal ', 'family')).rejects.toMatchObject({
      code: '23505',
    })
    expect(await setHousehold(owner, trip, editor, id)).toBe(1)
    expect(
      await mutateAs(db, owner, 'delete from public.trip_households where id = $1', [id]),
    ).toBe(1)
    expect(await householdOf(trip, editor)).toBeNull()
    expect(
      await superSelect('select 1 from public.trip_members where trip_id = $1', [trip]),
    ).toHaveLength(3)
  })
})

describe('remoção de membro com movimentação financeira (decisão: impedir)', () => {
  it('paid_by, participante e parte de acerto não saem nem são removidos', async () => {
    const { owner, editor, viewer, trip } = await setup()
    const payer = await signUp(db, 'payer')
    await addMember(db, owner, trip, payer, 'viewer')
    const expense = await createExpense(owner, trip, {
      paid_by: payer,
      amount_cents: 1000,
      splits: [{ user_id: viewer, amount_cents: 1000 }],
    })
    await insertSettlement(owner, { trip, from: owner, to: editor, amount: 100 })

    await expect(removeMember(owner, trip, payer)).rejects.toMatchObject(MEMBER_HAS_FINANCE)
    await expect(removeMember(viewer, trip, viewer)).rejects.toMatchObject(MEMBER_HAS_FINANCE)
    await expect(removeMember(editor, trip, editor)).rejects.toMatchObject(MEMBER_HAS_FINANCE)

    // Depois de apagar a despesa, payer e viewer podem sair.
    expect(await mutateAs(db, owner, 'delete from public.expenses where id = $1', [expense])).toBe(
      1,
    )
    expect(await removeMember(owner, trip, payer)).toBe(1)
    expect(await removeMember(viewer, trip, viewer)).toBe(1)
  })

  it('apagar a viagem com despesas, partes, acertos e núcleos funciona', async () => {
    const { owner, editor, viewer, trip } = await setup()
    await createExpense(owner, trip, {
      paid_by: editor,
      amount_cents: 1000,
      splits: [
        { user_id: viewer, amount_cents: 500 },
        { user_id: editor, amount_cents: 500 },
      ],
    })
    await insertSettlement(viewer, { trip, from: viewer, to: editor, amount: 500 })
    await mutateAs(
      db,
      owner,
      "insert into public.trip_households (trip_id, name, kind) values ($1, 'F', 'family')",
      [trip],
    )
    expect(await mutateAs(db, owner, 'delete from public.trips where id = $1', [trip])).toBe(1)
    for (const table of [
      'expenses',
      'expense_splits',
      'settlements',
      'trip_households',
      'trip_members',
    ]) {
      expect(
        await superSelect(`select 1 from public.${table} where trip_id = $1`, [trip]),
      ).toHaveLength(0)
    }
  })

  it('excluir a conta de quem tem movimentação mantém a linha de membro (ver delete-account.test.ts)', async () => {
    const { owner, viewer, trip } = await setup()
    await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 1000,
      splits: [{ user_id: viewer, amount_cents: 1000 }],
    })
    await db.query('delete from auth.users where id = $1', [viewer])
    expect(
      await superSelect(
        'select role from public.trip_members where trip_id = $1 and user_id = $2',
        [trip, viewer],
      ),
    ).toEqual([{ role: 'viewer' }])
  })

  it('superuser também não deixa paid_by órfão (FK composta deferred)', async () => {
    const { owner, viewer, trip } = await setup()
    await createExpense(owner, trip, {
      paid_by: viewer,
      amount_cents: 1000,
      splits: [{ user_id: owner, amount_cents: 1000 }],
    })
    await expect(
      db.transaction(async (tx) => {
        await tx.query(
          'alter table public.trip_members disable trigger trip_members_prevent_finance_orphans',
        )
        await tx.query('delete from public.trip_members where trip_id = $1 and user_id = $2', [
          trip,
          viewer,
        ])
      }),
    ).rejects.toMatchObject(FK_VIOLATION)
    expect(
      await superSelect('select 1 from public.trip_members where trip_id = $1 and user_id = $2', [
        trip,
        viewer,
      ]),
    ).toHaveLength(1)
  })
})

describe('invariante dos saldos com os dados gravados', () => {
  it('saldo = pago − devido + acertos pagos − acertos recebidos soma zero', async () => {
    const { owner, editor, viewer, trip } = await setup()
    await createExpense(owner, trip, {
      paid_by: owner,
      amount_cents: 10000,
      split_mode: 'equal',
      splits: [
        { user_id: owner, amount_cents: 3334 },
        { user_id: editor, amount_cents: 3333 },
        { user_id: viewer, amount_cents: 3333 },
      ],
    })
    await insertSettlement(viewer, { trip, from: viewer, to: owner, amount: 3333 })
    const rows = await queryAs<{ user_id: string; balance: string }>(
      db,
      viewer,
      `select m.user_id,
              (coalesce((select sum(e.amount_cents) from public.expenses e
                          where e.trip_id = m.trip_id and e.paid_by = m.user_id), 0)
             - coalesce((select sum(s.amount_cents) from public.expense_splits s
                          where s.trip_id = m.trip_id and s.user_id = m.user_id), 0)
             + coalesce((select sum(st.amount_cents) from public.settlements st
                          where st.trip_id = m.trip_id and st.from_user_id = m.user_id), 0)
             - coalesce((select sum(st.amount_cents) from public.settlements st
                          where st.trip_id = m.trip_id and st.to_user_id = m.user_id), 0))::text
                as balance
         from public.trip_members m
        where m.trip_id = $1`,
      [trip],
    )
    const balances = Object.fromEntries(rows.map((r) => [r.user_id, Number(r.balance)]))
    expect(balances).toEqual({ [owner]: 3333, [editor]: -3333, [viewer]: 0 })
    expect(Object.values(balances).reduce((a, b) => a + b, 0)).toBe(0)
  })
})

describe('anon', () => {
  it('não lê as tabelas financeiras nem executa as RPCs', async () => {
    for (const table of ['expenses', 'expense_splits', 'settlements', 'trip_households']) {
      await expect(queryAsAnon(db, `select * from public.${table}`)).rejects.toMatchObject(
        PERMISSION_DENIED,
      )
    }
    await expect(
      queryAsAnon(
        db,
        `select public.create_expense(gen_random_uuid(), gen_random_uuid(), 1, 'x', 'outros',
                '2027-01-12', 'by_amount', '[]')`,
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    await expect(
      queryAsAnon(
        db,
        `select public.update_expense(gen_random_uuid(), gen_random_uuid(), 1, 'x', 'outros',
                '2027-01-12', 'by_amount', '[]')`,
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    await expect(
      queryAsAnon(db, 'select private.trip_member_role(gen_random_uuid(), gen_random_uuid())'),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })
})

describe('funções e RLS do módulo financeiro', () => {
  it('RPCs: SECURITY DEFINER, VOLATILE, search_path vazio, EXECUTE só para authenticated', async () => {
    const rows = await superSelect(
      `select p.proname as name,
              p.prosecdef as definer,
              p.provolatile as volatility,
              'search_path=""' = any (coalesce(p.proconfig, '{}')) as empty_path,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
              exists (
                select 1 from aclexplode(p.proacl) a
                where a.grantee = 0 and a.privilege_type = 'EXECUTE'
              ) as public_role
         from pg_proc p
        where p.pronamespace = 'public'::regnamespace
          and p.proname in ('create_expense', 'update_expense')
        order by 1`,
    )
    const expected = {
      definer: true,
      volatility: 'v',
      empty_path: true,
      anon: false,
      authenticated: true,
      public_role: false,
    }
    expect(rows).toEqual([
      { name: 'create_expense', ...expected },
      { name: 'update_expense', ...expected },
    ])
  })

  it('helpers de validação e triggers não são executáveis por authenticated', async () => {
    const rows = await superSelect<{ name: string }>(
      `select p.oid::regprocedure::text as name
         from pg_proc p
        where p.oid in (
          'private.assert_expense_consistent(uuid)'::regprocedure,
          'private.parse_expense_splits(jsonb)'::regprocedure,
          'private.validate_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, integer)'::regprocedure,
          'public.expenses_check_splits_deferred()'::regprocedure,
          'public.trip_members_guard_role_change()'::regprocedure,
          'public.trip_members_prevent_finance_orphans()'::regprocedure,
          'public.trip_members_check_household()'::regprocedure,
          'public.trip_households_check_kind()'::regprocedure,
          'private.validate_expense_household(uuid, uuid, uuid)'::regprocedure,
          'public.trip_households_prevent_joint_orphans()'::regprocedure,
          'public.trip_members_guard_joint_household()'::regprocedure,
          'public.settlements_check_paid_at()'::regprocedure
        )
          and (has_function_privilege('authenticated', p.oid, 'execute')
               or has_function_privilege('anon', p.oid, 'execute'))`,
    )
    expect(rows).toEqual([])
  })

  it('todas as tabelas novas têm RLS habilitada', async () => {
    const rows = await superSelect(
      `select relname as name, relrowsecurity as rls from pg_class
        where oid in ('public.expenses'::regclass, 'public.expense_splits'::regclass,
                      'public.settlements'::regclass, 'public.trip_households'::regclass)
        order by 1`,
    )
    expect(rows).toEqual([
      { name: 'expense_splits', rls: true },
      { name: 'expenses', rls: true },
      { name: 'settlements', rls: true },
      { name: 'trip_households', rls: true },
    ])
  })
})
