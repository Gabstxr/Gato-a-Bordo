// @vitest-environment node
/**
 * Ciclo de vida: perda de acesso após saída/remoção, exclusão de usuários e de viagens.
 * Alguns testes DOCUMENTAM pendências de produto (M3, M4): passam enquanto o
 * comportamento atual continuar o mesmo e devem ser revistos quando forem resolvidas.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addMember, createTestDb, createTrip, mutateAs, queryAs, signUp } from './harness.ts'

const PERMISSION_DENIED = { code: '42501', message: expect.stringMatching(/permission denied/) }
// ON DELETE RESTRICT gera restrict_violation (23001), não foreign_key_violation (23503).
const RESTRICT_VIOLATION = { code: '23001', constraint: 'trips_created_by_fkey' }
const BUCKET = 'trip-covers'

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

function upload(userId: string, name: string): Promise<number> {
  return mutateAs(
    db,
    userId,
    'insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)',
    [BUCKET, name, userId],
  )
}

const leave = (userId: string, tripId: string) =>
  mutateAs(db, userId, 'delete from public.trip_members where trip_id = $1 and user_id = $2', [
    tripId,
    userId,
  ])

const removeMember = (ownerId: string, tripId: string, userId: string) =>
  mutateAs(db, ownerId, 'delete from public.trip_members where trip_id = $1 and user_id = $2', [
    tripId,
    userId,
  ])

const selectObject = 'select name from storage.objects where bucket_id = $1 and name = $2'
const selectMembers = 'select user_id from public.trip_members where trip_id = $1'
const selectProfile = 'select id from public.profiles where id = $1'

describe('perda de acesso após sair ou ser removido', () => {
  it.each([
    ['sai da viagem', 'leave'],
    ['é removido pelo owner', 'remove'],
  ] as const)('membro que %s perde storage e trip_members da viagem', async (_label, how) => {
    const owner = await signUp(db, 'owner')
    const member = await signUp(db, 'member')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, member, 'editor')
    const cover = `${trip}/capa.jpg`
    expect(await upload(owner, cover)).toBe(1)

    // Antes: lê o objeto e as linhas de membros.
    expect(await queryAs(db, member, selectObject, [BUCKET, cover])).toHaveLength(1)
    expect(await queryAs(db, member, selectMembers, [trip])).toHaveLength(2)

    const removed =
      how === 'leave' ? await leave(member, trip) : await removeMember(owner, trip, member)
    expect(removed).toBe(1)

    // Depois: nada da viagem; o objeto continua existindo.
    expect(await queryAs(db, member, selectObject, [BUCKET, cover])).toHaveLength(0)
    expect(await queryAs(db, member, selectMembers, [trip])).toHaveLength(0)
    expect(
      await queryAs(db, member, 'select * from public.trips where id = $1', [trip]),
    ).toHaveLength(0)
    expect(await superSelect(selectObject, [BUCKET, cover])).toHaveLength(1)
    // Também não volta a escrever no storage da viagem.
    expect(
      await mutateAs(db, member, 'delete from storage.objects where bucket_id = $1 and name = $2', [
        BUCKET,
        cover,
      ]),
    ).toBe(0)
  })

  it('profiles: deixa de ver ex-colegas, mas segue vendo quem divide outra viagem', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const c = await signUp(db, 'c')
    const trip1 = await createTrip(db, a)
    const trip2 = await createTrip(db, a)
    await addMember(db, a, trip1, b, 'viewer')
    await addMember(db, a, trip1, c, 'viewer')
    await addMember(db, a, trip2, c, 'viewer')

    // Antes: C vê A e B.
    expect(await queryAs(db, c, selectProfile, [a])).toHaveLength(1)
    expect(await queryAs(db, c, selectProfile, [b])).toHaveLength(1)

    // C sai de trip1 (ainda divide trip2 com A).
    expect(await leave(c, trip1)).toBe(1)
    expect(await queryAs(db, c, selectProfile, [a])).toHaveLength(1)
    expect(await queryAs(db, c, selectProfile, [b])).toHaveLength(0)
    expect(await queryAs(db, b, selectProfile, [c])).toHaveLength(0)
    expect(await queryAs(db, b, selectProfile, [a])).toHaveLength(1)

    // A remove B de trip1: os dois deixam de se ver.
    expect(await removeMember(a, trip1, b)).toBe(1)
    expect(await queryAs(db, b, selectProfile, [a])).toHaveLength(0)
    expect(await queryAs(db, a, selectProfile, [b])).toHaveLength(0)
    // O próprio profile continua visível.
    expect(await queryAs(db, b, selectProfile, [b])).toHaveLength(1)
  })
})

describe('profiles: escrita direta', () => {
  it('authenticated não insere profile (sem GRANT de INSERT)', async () => {
    const a = await signUp(db, 'a')
    await expect(
      mutateAs(db, a, "insert into public.profiles (id, display_name) values ($1, 'Dup')", [a]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    // Nem para um id inexistente/forjado.
    await expect(
      mutateAs(
        db,
        a,
        "insert into public.profiles (id, display_name) values (gen_random_uuid(), 'Forjado')",
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })

  it('authenticated não apaga profile, nem o próprio (sem GRANT de DELETE)', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    for (const target of [a, b]) {
      await expect(
        mutateAs(db, a, 'delete from public.profiles where id = $1', [target]),
      ).rejects.toMatchObject(PERMISSION_DENIED)
    }
    expect(
      await superSelect('select 1 from public.profiles where id in ($1, $2)', [a, b]),
    ).toHaveLength(2)
  })
})

describe('exclusão de usuários (auth.users)', () => {
  it('apagar usuário que criou viagem só dele apaga a viagem e o perfil (ver delete-account.test.ts)', async () => {
    const creator = await signUp(db, 'creator')
    const trip = await createTrip(db, creator)

    await db.query('delete from auth.users where id = $1', [creator])

    expect(
      await superSelect('select 1 from public.profiles where id = $1', [creator]),
    ).toHaveLength(0)
    expect(await superSelect('select 1 from public.trips where id = $1', [trip])).toHaveLength(0)
  })

  it('created_by de trips continua RESTRICT: o perfil não some com viagem criada', async () => {
    const creator = await signUp(db, 'creator')
    await createTrip(db, creator)

    await expect(
      db.query('delete from public.profiles where id = $1', [creator]),
    ).rejects.toMatchObject(RESTRICT_VIOLATION)
  })

  it('apagar usuário que só é membro remove a linha de trip_members em cascata', async () => {
    const owner = await signUp(db, 'owner')
    const member = await signUp(db, 'member')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, member, 'viewer')

    await db.query('delete from auth.users where id = $1', [member])

    expect(await superSelect('select 1 from public.profiles where id = $1', [member])).toHaveLength(
      0,
    )
    expect(
      await superSelect<{ user_id: string; role: string }>(
        'select user_id, role from public.trip_members where trip_id = $1',
        [trip],
      ),
    ).toEqual([{ user_id: owner, role: 'owner' }])
  })
})

describe('exclusão de viagem com capa', () => {
  it('PENDÊNCIA M4: o objeto do storage fica órfão, mas nenhum ex-membro o lê', async () => {
    const owner = await signUp(db, 'owner')
    const editor = await signUp(db, 'editor')
    const viewer = await signUp(db, 'viewer')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, editor, 'editor')
    await addMember(db, owner, trip, viewer, 'viewer')
    const cover = `${trip}/capa.jpg`
    expect(await upload(editor, cover)).toBe(1)
    expect(
      await mutateAs(db, owner, 'update public.trips set cover_path = $1 where id = $2', [
        cover,
        trip,
      ]),
    ).toBe(1)

    expect(await mutateAs(db, owner, 'delete from public.trips where id = $1', [trip])).toBe(1)

    // Pendência M4: sem FK entre trips e storage.objects, o objeto permanece no bucket.
    // Limpar exige Edge Function/job com service_role.
    expect(await superSelect(selectObject, [BUCKET, cover])).toHaveLength(1)

    for (const user of [owner, editor, viewer]) {
      expect(await queryAs(db, user, selectObject, [BUCKET, cover])).toHaveLength(0)
      expect(
        await mutateAs(db, user, 'delete from storage.objects where bucket_id = $1 and name = $2', [
          BUCKET,
          cover,
        ]),
      ).toBe(0)
    }
  })
})
