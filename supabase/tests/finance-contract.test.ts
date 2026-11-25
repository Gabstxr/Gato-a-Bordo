// @vitest-environment node
/**
 * Contrato motor ↔ banco: o payload que o motor financeiro (src/features/finance) monta é
 * aceito pelas RPCs create_expense/update_expense, é gravado sem alteração, e os saldos que o
 * motor calcula a partir das partes GRAVADAS batem com o saldo calculado em SQL.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  buildExpenseSplitsPayload,
  computeBalancesFromStored,
  type Expense,
  type ExpenseSplitPayloadItem,
  type HouseholdMap,
  type Result,
  type StoredExpense,
} from '@/features/finance'
import { addMember, createTestDb, createTrip, mutateAs, queryAs, signUp } from './harness.ts'

const MAX_CENTS = 1_000_000_000_000

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(`motor recusou: ${JSON.stringify(result.error)}`)
  return result.value
}

interface Ctx {
  trip: string
  owner: string
  editor: string
  members: string[]
  households: HouseholdMap
}

interface Meta {
  description?: string
  spent_on?: string
}

/** Grava a despesa do motor pela RPC create_expense, como `actor`. */
async function createFromEngine(
  ctx: Ctx,
  actor: string,
  expense: Expense,
  meta: Meta = {},
): Promise<{ id: string; payload: ExpenseSplitPayloadItem[] }> {
  const payload = unwrap(
    buildExpenseSplitsPayload(expense, { members: ctx.members, households: ctx.households }),
  )
  const rows = await queryAs<{ id: string }>(
    db,
    actor,
    'select public.create_expense($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::uuid) as id',
    [
      ctx.trip,
      expense.paidBy,
      expense.amountCents,
      meta.description ?? `Despesa ${expense.id}`,
      'outros',
      meta.spent_on ?? '2027-01-12',
      expense.splitMode,
      JSON.stringify(payload),
      expense.paidByHouseholdId ?? null,
    ],
  )
  const id = rows[0]?.id
  if (id === undefined) throw new Error('create_expense não devolveu id')
  return { id, payload }
}

/** Substitui a despesa `expenseId` pelo payload do motor via update_expense, como `actor`. */
async function updateFromEngine(
  ctx: Ctx,
  actor: string,
  expenseId: string,
  expense: Expense,
): Promise<ExpenseSplitPayloadItem[]> {
  const payload = unwrap(
    buildExpenseSplitsPayload(expense, { members: ctx.members, households: ctx.households }),
  )
  await queryAs(
    db,
    actor,
    'select public.update_expense($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::uuid)',
    [
      expenseId,
      expense.paidBy,
      expense.amountCents,
      `Despesa ${expense.id}`,
      'outros',
      '2027-01-13',
      expense.splitMode,
      JSON.stringify(payload),
      expense.paidByHouseholdId ?? null,
    ],
  )
  return payload
}

interface StoredSplit {
  user_id: string
  amount_cents: number
  shares: number | null
}

/** Partes gravadas (lidas como membro, via RLS), no formato do payload. */
async function storedSplits(ctx: Ctx, expenseId: string): Promise<StoredSplit[]> {
  const rows = await queryAs<{ user_id: string; amount_cents: string; shares: number | null }>(
    db,
    ctx.editor,
    `select user_id, amount_cents::text as amount_cents, shares
       from public.expense_splits where expense_id = $1 order by user_id`,
    [expenseId],
  )
  return rows.map((r) => ({ ...r, amount_cents: Number(r.amount_cents) }))
}

function asStored(payload: readonly ExpenseSplitPayloadItem[]): StoredSplit[] {
  return payload
    .map((p) => ({ user_id: p.user_id, amount_cents: p.amount_cents, shares: p.shares ?? null }))
    .sort((a, b) => (a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0))
}

/** Despesas + partes gravadas da viagem, no formato StoredExpense do motor. */
async function loadStoredExpenses(ctx: Ctx): Promise<StoredExpense[]> {
  const expenses = await queryAs<{
    id: string
    paid_by: string
    paid_by_household_id: string | null
    amount_cents: string
  }>(
    db,
    ctx.editor,
    `select id, paid_by, paid_by_household_id, amount_cents::text as amount_cents
       from public.expenses where trip_id = $1 order by id`,
    [ctx.trip],
  )
  const splits = await queryAs<{ expense_id: string; user_id: string; amount_cents: string }>(
    db,
    ctx.editor,
    `select expense_id, user_id, amount_cents::text as amount_cents
       from public.expense_splits where trip_id = $1 order by expense_id, user_id`,
    [ctx.trip],
  )
  return expenses.map((e) => ({
    id: e.id,
    paidBy: e.paid_by,
    paidByHouseholdId: e.paid_by_household_id,
    amountCents: Number(e.amount_cents),
    shares: splits
      .filter((s) => s.expense_id === e.id)
      .map((s) => ({ userId: s.user_id, amountCents: Number(s.amount_cents) })),
  }))
}

/** Mesma fórmula de finance.test.ts: pago − devido + acertos pagos − acertos recebidos. */
async function sqlBalances(ctx: Ctx): Promise<Record<string, number>> {
  const rows = await queryAs<{ user_id: string; balance: string }>(
    db,
    ctx.editor,
    `select m.user_id,
            (coalesce((select sum(e.amount_cents) from public.expenses e
                        where e.trip_id = m.trip_id and e.paid_by = m.user_id
                          and e.paid_by_household_id is null), 0)
           + coalesce((select sum(
                          e.amount_cents / n.cnt
                          + case when n.rk <= e.amount_cents % n.cnt then 1 else 0 end)
                         from public.expenses e
                         join lateral (
                           select count(*) over () as cnt,
                                  row_number() over (order by m2.user_id) as rk,
                                  m2.user_id
                             from public.trip_members m2
                            where m2.trip_id = e.trip_id
                              and m2.household_id = e.paid_by_household_id
                         ) n on n.user_id = m.user_id
                        where e.trip_id = m.trip_id
                          and e.paid_by_household_id is not null), 0)
           - coalesce((select sum(s.amount_cents) from public.expense_splits s
                        where s.trip_id = m.trip_id and s.user_id = m.user_id), 0)
           + coalesce((select sum(st.amount_cents) from public.settlements st
                        where st.trip_id = m.trip_id and st.from_user_id = m.user_id), 0)
           - coalesce((select sum(st.amount_cents) from public.settlements st
                        where st.trip_id = m.trip_id and st.to_user_id = m.user_id), 0))::text
              as balance
       from public.trip_members m
      where m.trip_id = $1`,
    [ctx.trip],
  )
  return Object.fromEntries(rows.map((r) => [r.user_id, Number(r.balance)]))
}

/** Saldos do motor (a partir do banco) = saldos do SQL, e a soma é zero nos dois. */
async function expectBalancesMatch(ctx: Ctx): Promise<void> {
  const expenses = await loadStoredExpenses(ctx)
  const engine = unwrap(
    computeBalancesFromStored({
      expenses,
      settlements: [],
      members: ctx.members,
      households: ctx.households,
    }),
  )
  const engineMap = Object.fromEntries(engine.map((b) => [b.userId, b.balanceCents]))
  const sql = await sqlBalances(ctx)
  expect(engineMap).toEqual(sql)
  expect(Object.values(sql).reduce((a, b) => a + b, 0)).toBe(0)
  expect(engine.reduce((a, b) => a + b.balanceCents, 0)).toBe(0)
}

/** Viagem com owner, editor e `viewers` viewers; opcionalmente um casal entre os 2 primeiros. */
async function setupTrip(viewers: number, couple: boolean): Promise<Ctx & { viewers: string[] }> {
  const owner = await signUp(db, 'owner')
  const editor = await signUp(db, 'editor')
  const trip = await createTrip(db, owner)
  await addMember(db, owner, trip, editor, 'editor')
  const viewerIds: string[] = []
  for (let i = 0; i < viewers; i += 1) {
    const viewer = await signUp(db, `viewer${i}`)
    await addMember(db, owner, trip, viewer, 'viewer')
    viewerIds.push(viewer)
  }

  const households = new Map<string, string>()
  if (couple) {
    const [a, b] = viewerIds
    if (a === undefined || b === undefined) throw new Error('casal precisa de 2 viewers')
    const rows = await queryAs<{ id: string }>(
      db,
      editor,
      `insert into public.trip_households (trip_id, name, kind)
       values ($1, 'Casal', 'couple') returning id`,
      [trip],
    )
    const householdId = rows[0]?.id
    if (householdId === undefined) throw new Error('núcleo não criado')
    const updated = await mutateAs(
      db,
      editor,
      'update public.trip_members set household_id = $1 where trip_id = $2 and user_id = any($3)',
      [householdId, trip, [a, b]],
    )
    expect(updated).toBe(2)
    households.set(a, householdId)
    households.set(b, householdId)
  }

  // Lista de membros como o cliente a obteria (RLS), não a montada no teste.
  const memberRows = await queryAs<{ user_id: string }>(
    db,
    editor,
    'select user_id from public.trip_members where trip_id = $1',
    [trip],
  )
  const members = memberRows.map((r) => r.user_id)
  expect(new Set(members)).toEqual(new Set([owner, editor, ...viewerIds]))
  return { trip, owner, editor, members, households, viewers: viewerIds }
}

describe('contrato motor ↔ banco (create_expense/update_expense + saldos)', () => {
  it('três modos, casal, parte 0, shares 1000 e total 10^12: gravado = payload; saldos batem', async () => {
    const ctx = await setupTrip(3, true)
    const [a, b, c] = ctx.viewers
    if (a === undefined || b === undefined || c === undefined) throw new Error('viewers')
    const householdId = ctx.households.get(a)
    if (householdId === undefined) throw new Error('casal')

    const scenarios: Expense[] = [
      // equal com casal (atalho = 2 pessoas) e resto de centavos: 10001 / 4.
      {
        id: 'equal-casal',
        paidBy: ctx.owner,
        amountCents: 10001,
        splitMode: 'equal',
        participants: [
          { kind: 'household', householdId },
          { kind: 'person', userId: ctx.owner },
          { kind: 'person', userId: c },
        ],
      },
      // by_amount com parte 0 (a pessoa continua listada).
      {
        id: 'by-amount-zero',
        paidBy: ctx.editor,
        amountCents: 5000,
        splitMode: 'by_amount',
        participants: [
          { userId: ctx.owner, amountCents: 4000 },
          { userId: c, amountCents: 1000 },
          { userId: ctx.editor, amountCents: 0 },
        ],
      },
      // by_share com casal (cotas por membro) e o teto de 1000 cotas.
      {
        id: 'by-share-1000',
        paidBy: c,
        amountCents: 100_003,
        splitMode: 'by_share',
        participants: [
          { kind: 'household', householdId, shares: 2 },
          { kind: 'person', userId: ctx.owner, shares: 1000 },
          { kind: 'person', userId: c, shares: 1 },
        ],
      },
      // Teto de valor: 10^12 em equal entre 3 (resto de 1 centavo).
      {
        id: 'equal-max',
        paidBy: a,
        amountCents: MAX_CENTS,
        splitMode: 'equal',
        participants: [
          { kind: 'person', userId: ctx.owner },
          { kind: 'person', userId: ctx.editor },
          { kind: 'person', userId: b },
        ],
      },
      // Teto de valor em by_share com cotas desiguais.
      {
        id: 'by-share-max',
        paidBy: b,
        amountCents: MAX_CENTS,
        splitMode: 'by_share',
        participants: [
          { kind: 'person', userId: ctx.editor, shares: 7 },
          { kind: 'person', userId: c, shares: 1000 },
          { kind: 'household', householdId, shares: 3 },
        ],
      },
    ]

    for (const expense of scenarios) {
      const { id, payload } = await createFromEngine(ctx, ctx.editor, expense)
      expect(await storedSplits(ctx, id), expense.id).toEqual(asStored(payload))
    }

    // Casal entra como as duas pessoas na despesa gravada.
    const casal = await createFromEngine(ctx, ctx.editor, {
      id: 'casal-sozinho',
      paidBy: ctx.owner,
      amountCents: 300,
      splitMode: 'equal',
      participants: [{ kind: 'household', householdId }],
    })
    expect((await storedSplits(ctx, casal.id)).map((s) => s.user_id).sort()).toEqual([a, b].sort())

    await expectBalancesMatch(ctx)
  })

  it('conta conjunta: paidByHouseholdId vai à RPC e o pago do núcleo bate com o SQL', async () => {
    const ctx = await setupTrip(3, true)
    const [a, , c] = ctx.viewers
    if (a === undefined || c === undefined) throw new Error('viewers')
    const householdId = ctx.households.get(a)
    if (householdId === undefined) throw new Error('casal')

    // R$ 300,01 pagos pelo casal, divididos entre o casal e c (resto de centavo no pago).
    const { id } = await createFromEngine(ctx, ctx.editor, {
      id: 'conjunta',
      paidBy: a,
      paidByHouseholdId: householdId,
      amountCents: 30_001,
      splitMode: 'equal',
      participants: [
        { kind: 'household', householdId },
        { kind: 'person', userId: c },
      ],
    })
    const rows = await queryAs<{ paid_by_household_id: string | null }>(
      db,
      ctx.editor,
      'select paid_by_household_id from public.expenses where id = $1',
      [id],
    )
    expect(rows[0]?.paid_by_household_id).toBe(householdId)
    await expectBalancesMatch(ctx)
  })

  it('update_expense com outro payload do motor: partes substituídas e saldos batem', async () => {
    const ctx = await setupTrip(3, true)
    const [a, , c] = ctx.viewers
    if (a === undefined || c === undefined) throw new Error('viewers')
    const householdId = ctx.households.get(a)
    if (householdId === undefined) throw new Error('casal')

    const { id } = await createFromEngine(ctx, ctx.editor, {
      id: 'antes',
      paidBy: ctx.owner,
      amountCents: 9000,
      splitMode: 'equal',
      participants: [
        { kind: 'person', userId: ctx.owner },
        { kind: 'person', userId: ctx.editor },
        { kind: 'person', userId: c },
      ],
    })
    await expectBalancesMatch(ctx)

    // Owner edita: outro pagador, outro modo, casal entra, editor sai.
    const payload = await updateFromEngine(ctx, ctx.owner, id, {
      id: 'depois',
      paidBy: c,
      amountCents: 12_345,
      splitMode: 'by_share',
      participants: [
        { kind: 'household', householdId, shares: 1 },
        { kind: 'person', userId: ctx.owner, shares: 3 },
      ],
    })
    expect(await storedSplits(ctx, id)).toEqual(asStored(payload))
    await expectBalancesMatch(ctx)

    // E de volta para by_amount (shares precisam sumir das partes gravadas).
    const payload2 = await updateFromEngine(ctx, ctx.editor, id, {
      id: 'depois-2',
      paidBy: ctx.editor,
      amountCents: 7000,
      splitMode: 'by_amount',
      participants: [
        { userId: ctx.owner, amountCents: 7000 },
        { userId: c, amountCents: 0 },
      ],
    })
    const stored = await storedSplits(ctx, id)
    expect(stored).toEqual(asStored(payload2))
    expect(stored.every((s) => s.shares === null)).toBe(true)
    await expectBalancesMatch(ctx)
  })

  it('100 partes (limite) em by_share e equal com total 10^12', async () => {
    const ctx = await setupTrip(98, false)
    expect(ctx.members).toHaveLength(100)

    const byShare = await createFromEngine(ctx, ctx.editor, {
      id: 'cem-cotas',
      paidBy: ctx.owner,
      amountCents: MAX_CENTS - 7,
      splitMode: 'by_share',
      participants: ctx.members.map((userId, i) => ({
        kind: 'person' as const,
        userId,
        shares: ((i * 37) % 1000) + 1,
      })),
    })
    expect(byShare.payload).toHaveLength(100)
    expect(await storedSplits(ctx, byShare.id)).toEqual(asStored(byShare.payload))

    const equal = await createFromEngine(ctx, ctx.owner, {
      id: 'cem-iguais',
      paidBy: ctx.editor,
      amountCents: MAX_CENTS - 1,
      splitMode: 'equal',
      participants: ctx.members.map((userId) => ({ kind: 'person' as const, userId })),
    })
    expect(await storedSplits(ctx, equal.id)).toEqual(asStored(equal.payload))

    await expectBalancesMatch(ctx)
  })

  it('servidor recusa `shares` fora de by_share (o motor nunca gera; payload montado à mão)', async () => {
    const ctx = await setupTrip(1, false)
    const [v] = ctx.viewers
    if (v === undefined) throw new Error('viewer')

    // Payload legítimo de by_share, vindo do motor (com shares)...
    const payload = unwrap(
      buildExpenseSplitsPayload(
        {
          id: 'x',
          paidBy: ctx.owner,
          amountCents: 3000,
          splitMode: 'by_share',
          participants: [
            { kind: 'person', userId: ctx.owner, shares: 2 },
            { kind: 'person', userId: v, shares: 1 },
          ],
        },
        { members: ctx.members, households: ctx.households },
      ),
    )
    expect(payload.every((p) => p.shares !== undefined)).toBe(true)

    // ...e o motor, em by_amount/equal, nunca põe a chave `shares`.
    const byAmount = unwrap(
      buildExpenseSplitsPayload(
        {
          id: 'y',
          paidBy: ctx.owner,
          amountCents: 3000,
          splitMode: 'by_amount',
          participants: [
            { userId: ctx.owner, amountCents: 2000 },
            { userId: v, amountCents: 1000 },
          ],
        },
        { members: ctx.members, households: ctx.households },
      ),
    )
    expect(byAmount.some((p) => 'shares' in p)).toBe(false)

    // Montado à mão: o mesmo payload com shares enviado como by_amount e como equal.
    for (const mode of ['by_amount', 'equal'] as const) {
      await expect(
        queryAs(
          db,
          ctx.editor,
          'select public.create_expense($1, $2, $3, $4, $5, $6, $7, $8::jsonb)',
          [ctx.trip, ctx.owner, 3000, 'X', 'outros', '2027-01-12', mode, JSON.stringify(payload)],
        ),
        mode,
      ).rejects.toMatchObject({ code: '22023', message: 'invalid_split_shares' })
    }

    // update_expense também recusa.
    const { id } = await createFromEngine(ctx, ctx.editor, {
      id: 'z',
      paidBy: ctx.owner,
      amountCents: 3000,
      splitMode: 'by_amount',
      participants: [
        { userId: ctx.owner, amountCents: 2000 },
        { userId: v, amountCents: 1000 },
      ],
    })
    await expect(
      queryAs(
        db,
        ctx.editor,
        'select public.update_expense($1, $2, $3, $4, $5, $6, $7, $8::jsonb)',
        [id, ctx.owner, 3000, 'X', 'outros', '2027-01-12', 'by_amount', JSON.stringify(payload)],
      ),
    ).rejects.toMatchObject({ code: '22023', message: 'invalid_split_shares' })

    expect(
      (await loadStoredExpenses(ctx)).map((e) => e.id),
      'nenhuma despesa extra gravada',
    ).toEqual([id])
    await expectBalancesMatch(ctx)
  })
})
