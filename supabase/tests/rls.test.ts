// @vitest-environment node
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

// 42501 (insufficient_privilege) tem duas origens; a mensagem diz qual barreira negou:
// a política de RLS ou a falta de GRANT (tabela, coluna, schema ou função).
const RLS_VIOLATION = { code: '42501', message: expect.stringMatching(/row-level security/) }
const PERMISSION_DENIED = { code: '42501', message: expect.stringMatching(/permission denied/) }
const CHECK_VIOLATION = { code: '23514' }
// Trigger trip_members_guard_role_change: só o owner da viagem troca role.
const ROLE_CHANGE_NOT_ALLOWED = { code: '42501', message: 'role_change_not_allowed' }

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

/** Lê como superuser (ignora RLS) para conferir o estado real. */
async function superSelect<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows
}

describe('profiles', () => {
  it('cria o profile no cadastro com display_name do metadata', async () => {
    const id = await signUp(db, 'ana', { display_name: '  Ana Souza  ' })
    const rows = await superSelect<{ display_name: string }>(
      'select display_name from public.profiles where id = $1',
      [id],
    )
    expect(rows).toEqual([{ display_name: 'Ana Souza' }])
  })

  it('sem nome no metadata usa Viajante (não expõe parte do e-mail)', async () => {
    const id = await signUp(db, 'bruno')
    const rows = await superSelect<{ display_name: string }>(
      'select display_name from public.profiles where id = $1',
      [id],
    )
    expect(rows).toEqual([{ display_name: 'Viajante' }])
  })

  it.each([
    [{ full_name: ' Carla Dias ', name: 'carla' }, 'Carla Dias'],
    [{ name: 'Davi' }, 'Davi'],
    [{ display_name: 'Eva', full_name: 'Eva Lima', name: 'eva' }, 'Eva'],
    [{ display_name: '   ', full_name: 'Fábio Reis' }, 'Fábio Reis'],
  ])('usa display_name, full_name ou name do metadata (%j)', async (metadata, expected) => {
    const id = await signUp(db, 'meta', metadata)
    const rows = await superSelect<{ display_name: string }>(
      'select display_name from public.profiles where id = $1',
      [id],
    )
    expect(rows).toEqual([{ display_name: expected }])
  })

  it('avatar_url não é gravável pela API; o CHECK https continua valendo', async () => {
    const a = await signUp(db, 'a')
    await expect(
      mutateAs(db, a, 'update public.profiles set avatar_url = $1 where id = $2', [
        'https://exemplo.test/avatar.png',
        a,
      ]),
    ).rejects.toMatchObject(PERMISSION_DENIED)

    // CHECK conferido como superuser (único caminho de escrita que sobrou).
    const setAvatar = async (url: string | null) =>
      (await db.query('update public.profiles set avatar_url = $1 where id = $2', [url, a]))
        .affectedRows
    for (const url of [
      'http://exemplo.test/a.png',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'https://',
      'https://exemplo.test/a b.png',
      '//exemplo.test/a.png',
    ]) {
      await expect(setAvatar(url)).rejects.toMatchObject(CHECK_VIOLATION)
    }
    expect(await setAvatar('https://exemplo.test/avatar.png')).toBe(1)
    expect(await setAvatar(null)).toBe(1)
  })

  it('B só vê o profile de A depois de dividirem uma viagem', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const select = 'select id from public.profiles where id = $1'

    expect(await queryAs(db, b, select, [a])).toHaveLength(0)
    expect(await queryAs(db, b, select, [b])).toHaveLength(1)

    const trip = await createTrip(db, a)
    await addMember(db, a, trip, b, 'viewer')

    expect(await queryAs(db, b, select, [a])).toHaveLength(1)
    expect(await queryAs(db, a, select, [b])).toHaveLength(1)
  })

  it('cada um só atualiza o próprio profile e não troca o id', async () => {
    const a = await signUp(db, 'a', { display_name: 'A' })
    const b = await signUp(db, 'b', { display_name: 'B' })

    expect(
      await mutateAs(db, b, 'update public.profiles set display_name = $1 where id = $2', [
        'hackeado',
        a,
      ]),
    ).toBe(0)
    expect(
      await mutateAs(db, a, 'update public.profiles set display_name = $1 where id = $2', [
        'Novo A',
        a,
      ]),
    ).toBe(1)
    await expect(
      mutateAs(db, a, 'update public.profiles set id = $1 where id = $2', [b, a]),
    ).rejects.toMatchObject(PERMISSION_DENIED)

    const rows = await superSelect<{ id: string; display_name: string }>(
      'select id, display_name from public.profiles where id in ($1, $2) order by display_name',
      [a, b],
    )
    expect(rows.map((r) => r.display_name)).toEqual(['B', 'Novo A'])
  })

  it('rejeita display_name vazio', async () => {
    const a = await signUp(db, 'a')
    await expect(
      mutateAs(db, a, "update public.profiles set display_name = '   ' where id = $1", [a]),
    ).rejects.toMatchObject(CHECK_VIOLATION)
  })
})

describe('trips: criação e isolamento', () => {
  it('A cria a viagem (insert ... returning) e vira owner', async () => {
    const a = await signUp(db, 'a')
    const trip = await createTrip(db, a, { title: 'Japão' })

    const members = await superSelect<{ user_id: string; role: string }>(
      'select user_id, role from public.trip_members where trip_id = $1',
      [trip],
    )
    expect(members).toEqual([{ user_id: a, role: 'owner' }])

    const visible = await queryAs<{ title: string; created_by: string }>(
      db,
      a,
      'select title, created_by from public.trips where id = $1',
      [trip],
    )
    expect(visible).toEqual([{ title: 'Japão', created_by: a }])
  })

  it('created_by recebe auth.uid() por padrão', async () => {
    const a = await signUp(db, 'a')
    const trip = await createTrip(db, a)
    const rows = await superSelect<{ created_by: string }>(
      'select created_by from public.trips where id = $1',
      [trip],
    )
    expect(rows).toEqual([{ created_by: a }])
  })

  it('não membro não vê, não atualiza e não apaga a viagem', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const trip = await createTrip(db, a, { title: 'Original' })

    expect(await queryAs(db, b, 'select * from public.trips where id = $1', [trip])).toHaveLength(0)
    expect(await queryAs(db, b, 'select * from public.trips')).toHaveLength(0)
    expect(
      await queryAs(db, b, 'select * from public.trip_members where trip_id = $1', [trip]),
    ).toHaveLength(0)
    expect(
      await mutateAs(db, b, "update public.trips set title = 'Invadida' where id = $1", [trip]),
    ).toBe(0)
    expect(await mutateAs(db, b, 'delete from public.trips where id = $1', [trip])).toBe(0)

    const rows = await superSelect<{ title: string }>(
      'select title from public.trips where id = $1',
      [trip],
    )
    expect(rows).toEqual([{ title: 'Original' }])
  })

  it('rejeita created_by forjado com o id de outro usuário', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    await expect(
      mutateAs(
        db,
        b,
        `insert into public.trips (title, destination, start_date, end_date, created_by)
         values ('Forjada', 'Roma', '2027-02-01', '2027-02-05', $1)`,
        [a],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
    const rows = await superSelect("select 1 from public.trips where title = 'Forjada'")
    expect(rows).toHaveLength(0)
  })

  it('não permite trocar created_by nem id pela API', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const trip = await createTrip(db, a)
    await expect(
      mutateAs(db, a, 'update public.trips set created_by = $1 where id = $2', [b, trip]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    await expect(
      mutateAs(db, a, 'update public.trips set id = gen_random_uuid() where id = $1', [trip]),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })

  it('authenticated não pode dar TRUNCATE (que ignoraria a RLS)', async () => {
    const a = await signUp(db, 'a')
    await expect(mutateAs(db, a, 'truncate public.trips cascade')).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
  })

  it('owner apaga a viagem e os membros vão junto', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const trip = await createTrip(db, a)
    await addMember(db, a, trip, b, 'viewer')

    expect(await mutateAs(db, a, 'delete from public.trips where id = $1', [trip])).toBe(1)
    expect(
      await superSelect('select 1 from public.trip_members where trip_id = $1', [trip]),
    ).toHaveLength(0)
  })

  it('atualiza updated_at em cada update', async () => {
    const a = await signUp(db, 'a')
    const trip = await createTrip(db, a)
    await db.query("update public.trips set updated_at = now() - interval '1 day' where id = $1", [
      trip,
    ])
    await mutateAs(db, a, "update public.trips set title = 'Renomeada' where id = $1", [trip])
    const rows = await superSelect<{ fresh: boolean }>(
      "select updated_at > now() - interval '1 minute' as fresh from public.trips where id = $1",
      [trip],
    )
    expect(rows).toEqual([{ fresh: true }])
  })
})

describe('anon', () => {
  it('não lê nada', async () => {
    const a = await signUp(db, 'a')
    const trip = await createTrip(db, a)
    // Objeto real no bucket: sem ele, "0 linhas" passaria até sem política nenhuma.
    await db.query(
      "insert into storage.objects (bucket_id, name, owner) values ('trip-covers', $1, $2)",
      [`${trip}/anon-check.jpg`, a],
    )
    expect(
      await superSelect('select 1 from storage.objects where name = $1', [
        `${trip}/anon-check.jpg`,
      ]),
    ).toHaveLength(1)

    for (const table of ['public.trips', 'public.trip_members', 'public.profiles']) {
      await expect(queryAsAnon(db, `select * from ${table}`)).rejects.toMatchObject(
        PERMISSION_DENIED,
      )
    }
    expect(await queryAsAnon(db, 'select * from storage.objects')).toHaveLength(0)
  })

  it('não cria viagem', async () => {
    await expect(
      queryAsAnon(
        db,
        `insert into public.trips (title, destination, start_date, end_date)
         values ('Anônima', 'Paris', '2027-01-01', '2027-01-02')`,
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
  })

  it('não executa os helpers de pertencimento (sem acesso ao schema private)', async () => {
    for (const call of [
      'select private.is_trip_member(gen_random_uuid())',
      'select private.trip_role_of(gen_random_uuid())',
      'select private.my_trip_ids()',
      "select private.my_trip_ids_with_role(array['owner']::public.trip_role[])",
      'select private.my_co_member_ids()',
    ]) {
      await expect(queryAsAnon(db, call)).rejects.toMatchObject(PERMISSION_DENIED)
    }
  })
})

describe('helpers SECURITY DEFINER', () => {
  it('no schema public, só as RPCs (convite, despesa, acerto e roteiro) são executáveis, e só por authenticated', async () => {
    const forAnon = await superSelect<{ name: string }>(
      `select p.proname as name
       from pg_proc p
       where p.pronamespace = 'public'::regnamespace
         and p.prosecdef
         and has_function_privilege('anon', p.oid, 'execute')`,
    )
    expect(forAnon).toEqual([])
    const forAuthenticated = await superSelect<{ name: string }>(
      `select p.proname as name
       from pg_proc p
       where p.pronamespace = 'public'::regnamespace
         and p.prosecdef
         and has_function_privilege('authenticated', p.oid, 'execute')
       order by 1`,
    )
    expect(forAuthenticated.map((r) => r.name)).toEqual([
      'accept_trip_invite',
      'confirm_settlement',
      'create_expense',
      'create_trip_invite',
      'get_trip_invite',
      'reorder_itinerary_day',
      'update_expense',
    ])
  })

  it('funções de trigger (inclusive a trava de troca de papel) não são executáveis pela API', async () => {
    const guard = await superSelect<{ name: string }>(
      `select p.proname as name
         from pg_proc p
        where p.oid = 'public.trip_members_guard_role_change()'::regprocedure
          and p.prorettype = 'trigger'::regtype`,
    )
    expect(guard).toEqual([{ name: 'trip_members_guard_role_change' }])
    const executable = await superSelect<{ name: string }>(
      `select p.oid::regprocedure::text as name
         from pg_proc p
        where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
          and p.prorettype = 'trigger'::regtype
          and (has_function_privilege('authenticated', p.oid, 'execute')
               or has_function_privilege('anon', p.oid, 'execute'))
        order by 1`,
    )
    expect(executable).toEqual([])
  })

  it('todos têm search_path vazio', async () => {
    const rows = await superSelect<{ name: string }>(
      `select p.pronamespace::regnamespace || '.' || p.proname as name
       from pg_proc p
       where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
         and p.prosecdef
         and not ('search_path=""' = any (coalesce(p.proconfig, '{}')))`,
    )
    expect(rows).toEqual([])
  })

  it('my_trip_ids devolve só as viagens do usuário autenticado', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const tripA = await createTrip(db, a)
    const tripB = await createTrip(db, b)
    await addMember(db, b, tripB, a, 'viewer')
    const ids = await queryAs<{ id: string }>(
      db,
      a,
      'select private.my_trip_ids() as id order by 1',
    )
    expect(ids.map((r) => r.id).sort()).toEqual([tripA, tripB].sort())
    const owned = await queryAs<{ id: string }>(
      db,
      a,
      "select private.my_trip_ids_with_role(array['owner']::public.trip_role[]) as id",
    )
    expect(owned).toEqual([{ id: tripA }])
  })
})

describe('papéis: viewer, editor e owner', () => {
  it('viewer vê a viagem mas não atualiza nem apaga', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const trip = await createTrip(db, a, { title: 'Chile' })
    await addMember(db, a, trip, b, 'viewer')

    expect(await queryAs(db, b, 'select title from public.trips where id = $1', [trip])).toEqual([
      { title: 'Chile' },
    ])
    expect(
      await queryAs(db, b, 'select user_id from public.trip_members where trip_id = $1', [trip]),
    ).toHaveLength(2)
    expect(
      await mutateAs(db, b, "update public.trips set title = 'Mudou' where id = $1", [trip]),
    ).toBe(0)
    expect(await mutateAs(db, b, 'delete from public.trips where id = $1', [trip])).toBe(0)
  })

  it('viewer não consegue se promover nem se tornar owner', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const trip = await createTrip(db, a)
    await addMember(db, a, trip, b, 'viewer')

    for (const role of ['editor', 'owner']) {
      expect(
        await mutateAs(
          db,
          b,
          'update public.trip_members set role = $1 where trip_id = $2 and user_id = $3',
          [role, trip, b],
        ),
      ).toBe(0)
    }
    // Também não pode se reinserir nem inserir outra pessoa (sem GRANT de INSERT).
    const c = await signUp(db, 'c')
    await expect(
      mutateAs(
        db,
        b,
        "insert into public.trip_members (trip_id, user_id, role) values ($1, $2, 'editor')",
        [trip, c],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)

    const rows = await superSelect<{ role: string }>(
      'select role from public.trip_members where trip_id = $1 and user_id = $2',
      [trip, b],
    )
    expect(rows).toEqual([{ role: 'viewer' }])
  })

  it('usuário não entra sozinho numa viagem alheia', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const trip = await createTrip(db, a)
    for (const role of ['viewer', 'editor', 'owner']) {
      await expect(
        mutateAs(
          db,
          b,
          'insert into public.trip_members (trip_id, user_id, role) values ($1, $2, $3)',
          [trip, b, role],
        ),
      ).rejects.toMatchObject(PERMISSION_DENIED)
    }
    expect(
      await superSelect('select 1 from public.trip_members where trip_id = $1 and user_id = $2', [
        trip,
        b,
      ]),
    ).toHaveLength(0)
  })

  it('owner NÃO consegue inserir membro diretamente (só por convite)', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const trip = await createTrip(db, a)
    for (const role of ['viewer', 'editor']) {
      await expect(
        mutateAs(
          db,
          a,
          'insert into public.trip_members (trip_id, user_id, role) values ($1, $2, $3)',
          [trip, b, role],
        ),
      ).rejects.toMatchObject(PERMISSION_DENIED)
    }
    // Nem a política antiga nem o GRANT de INSERT (tabela ou coluna) existem mais.
    const policies = await superSelect(
      "select 1 from pg_policies where tablename = 'trip_members' and cmd = 'INSERT'",
    )
    expect(policies).toHaveLength(0)
    const privileges = await superSelect<{ table_insert: boolean; column_insert: boolean }>(
      `select has_table_privilege('authenticated', 'public.trip_members', 'insert') as table_insert,
              has_any_column_privilege('authenticated', 'public.trip_members', 'insert') as column_insert`,
    )
    expect(privileges).toEqual([{ table_insert: false, column_insert: false }])
    expect(
      await superSelect('select 1 from public.trip_members where trip_id = $1 and user_id = $2', [
        trip,
        b,
      ]),
    ).toHaveLength(0)
  })

  it('owner promove B a editor: B atualiza, mas não apaga nem gerencia membros', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const c = await signUp(db, 'c')
    const trip = await createTrip(db, a)
    await addMember(db, a, trip, b, 'viewer')

    expect(
      await mutateAs(
        db,
        a,
        "update public.trip_members set role = 'editor' where trip_id = $1 and user_id = $2",
        [trip, b],
      ),
    ).toBe(1)

    expect(
      await mutateAs(db, b, "update public.trips set title = 'Editada por B' where id = $1", [
        trip,
      ]),
    ).toBe(1)
    expect(await mutateAs(db, b, 'delete from public.trips where id = $1', [trip])).toBe(0)
    await expect(
      mutateAs(
        db,
        b,
        "insert into public.trip_members (trip_id, user_id, role) values ($1, $2, 'viewer')",
        [trip, c],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)

    const rows = await superSelect<{ title: string }>(
      'select title from public.trips where id = $1',
      [trip],
    )
    expect(rows).toEqual([{ title: 'Editada por B' }])
  })

  it('owner remove um membro', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const trip = await createTrip(db, a)
    await addMember(db, a, trip, b, 'editor')

    expect(
      await mutateAs(db, a, 'delete from public.trip_members where trip_id = $1 and user_id = $2', [
        trip,
        b,
      ]),
    ).toBe(1)
    expect(await queryAs(db, b, 'select * from public.trips where id = $1', [trip])).toHaveLength(0)
  })

  it('ninguém mexe na linha de owner via trip_members', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const c = await signUp(db, 'c')
    const trip = await createTrip(db, a)
    await addMember(db, a, trip, b, 'editor')

    const updateOwnerRow =
      "update public.trip_members set role = 'viewer' where trip_id = $1 and user_id = $2"
    const deleteOwnerRow = 'delete from public.trip_members where trip_id = $1 and user_id = $2'

    // O próprio owner não rebaixa nem apaga a sua linha. Desde a migration financeira, owner
    // e editor passam no USING da política de núcleo (household_id), então a troca de role
    // é recusada (WITH CHECK para o owner; trigger para o editor) em vez de afetar 0 linhas.
    await expect(mutateAs(db, a, updateOwnerRow, [trip, a])).rejects.toMatchObject(RLS_VIOLATION)
    expect(await mutateAs(db, a, deleteOwnerRow, [trip, a])).toBe(0)
    // Editor também não.
    await expect(mutateAs(db, b, updateOwnerRow, [trip, a])).rejects.toMatchObject(
      ROLE_CHANGE_NOT_ALLOWED,
    )
    expect(await mutateAs(db, b, deleteOwnerRow, [trip, a])).toBe(0)
    // Owner não cria outro owner nem promove alguém a owner.
    await expect(
      mutateAs(
        db,
        a,
        "insert into public.trip_members (trip_id, user_id, role) values ($1, $2, 'owner')",
        [trip, c],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    await expect(
      mutateAs(
        db,
        a,
        "update public.trip_members set role = 'owner' where trip_id = $1 and user_id = $2",
        [trip, b],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)

    const rows = await superSelect<{ user_id: string; role: string }>(
      'select user_id, role from public.trip_members where trip_id = $1 order by role',
      [trip],
    )
    expect(rows).toEqual([
      { user_id: a, role: 'owner' },
      { user_id: b, role: 'editor' },
    ])
  })

  it('owner de uma viagem não gerencia membros de outra', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const x = await signUp(db, 'x')
    const tripA = await createTrip(db, a)
    await createTrip(db, b)
    await addMember(db, a, tripA, x, 'viewer')

    expect(
      await mutateAs(db, b, 'delete from public.trip_members where trip_id = $1 and user_id = $2', [
        tripA,
        x,
      ]),
    ).toBe(0)
    await expect(
      mutateAs(
        db,
        b,
        "insert into public.trip_members (trip_id, user_id, role) values ($1, $2, 'viewer')",
        [tripA, b],
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED)
    // Nem altera o papel de membro da viagem alheia.
    expect(
      await mutateAs(
        db,
        b,
        "update public.trip_members set role = 'editor' where trip_id = $1 and user_id = $2",
        [tripA, x],
      ),
    ).toBe(0)

    const rows = await superSelect<{ role: string }>(
      'select role from public.trip_members where trip_id = $1 and user_id = $2',
      [tripA, x],
    )
    expect(rows).toEqual([{ role: 'viewer' }])
  })

  it('editor não altera papel nem remove outros membros', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const c = await signUp(db, 'c')
    const trip = await createTrip(db, a)
    await addMember(db, a, trip, b, 'editor')
    await addMember(db, a, trip, c, 'viewer')

    // Editor passa no USING da política de núcleo; a troca de role cai no trigger de guarda.
    await expect(
      mutateAs(
        db,
        b,
        "update public.trip_members set role = 'editor' where trip_id = $1 and user_id = $2",
        [trip, c],
      ),
    ).rejects.toMatchObject(ROLE_CHANGE_NOT_ALLOWED)
    expect(
      await mutateAs(db, b, 'delete from public.trip_members where trip_id = $1 and user_id = $2', [
        trip,
        c,
      ]),
    ).toBe(0)
    // Nem com um comando sem filtro.
    await expect(
      mutateAs(db, b, "update public.trip_members set role = 'viewer'"),
    ).rejects.toMatchObject(ROLE_CHANGE_NOT_ALLOWED)

    const rows = await superSelect<{ user_id: string; role: string }>(
      'select user_id, role from public.trip_members where trip_id = $1 order by role',
      [trip],
    )
    expect(rows).toEqual([
      { user_id: a, role: 'owner' },
      { user_id: b, role: 'editor' },
      { user_id: c, role: 'viewer' },
    ])
  })

  it('upsert em trip_members não cria nem promove a owner', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const c = await signUp(db, 'c')
    const trip = await createTrip(db, a)
    await addMember(db, a, trip, b, 'editor')
    const upsert = `insert into public.trip_members (trip_id, user_id, role) values ($1, $2, $3)
       on conflict (trip_id, user_id) do update set role = excluded.role`

    // Sem GRANT de INSERT, todo upsert é negado antes da RLS, inclusive o do owner.
    // Owner tentando promover um membro existente ou criar um owner novo.
    await expect(mutateAs(db, a, upsert, [trip, b, 'owner'])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    await expect(mutateAs(db, a, upsert, [trip, c, 'owner'])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    // Editor tentando se promover a owner.
    await expect(mutateAs(db, b, upsert, [trip, b, 'owner'])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    // Owner tentando se rebaixar pela própria linha.
    await expect(mutateAs(db, a, upsert, [trip, a, 'viewer'])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    // Nem o upsert "legítimo" de troca de papel passa mais.
    await expect(mutateAs(db, a, upsert, [trip, b, 'viewer'])).rejects.toMatchObject(
      PERMISSION_DENIED,
    )
    // Caminho legítimo: owner troca o papel de B para viewer via update.
    expect(
      await mutateAs(
        db,
        a,
        "update public.trip_members set role = 'viewer' where trip_id = $1 and user_id = $2",
        [trip, b],
      ),
    ).toBe(1)

    const rows = await superSelect<{ user_id: string; role: string }>(
      'select user_id, role from public.trip_members where trip_id = $1 order by role',
      [trip],
    )
    expect(rows).toEqual([
      { user_id: a, role: 'owner' },
      { user_id: b, role: 'viewer' },
    ])
  })

  it('viewer não altera cover_path', async () => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const trip = await createTrip(db, a)
    await addMember(db, a, trip, b, 'viewer')

    expect(
      await mutateAs(db, b, 'update public.trips set cover_path = $1 where id = $2', [
        `${trip}/viewer.jpg`,
        trip,
      ]),
    ).toBe(0)
    const rows = await superSelect<{ cover_path: string | null }>(
      'select cover_path from public.trips where id = $1',
      [trip],
    )
    expect(rows).toEqual([{ cover_path: null }])
  })
})

describe('saída da viagem', () => {
  it.each(['editor', 'viewer'] as const)('%s sai da viagem e deixa de vê-la', async (role) => {
    const a = await signUp(db, 'a')
    const b = await signUp(db, 'b')
    const trip = await createTrip(db, a)
    await addMember(db, a, trip, b, role)

    expect(
      await mutateAs(db, b, 'delete from public.trip_members where trip_id = $1 and user_id = $2', [
        trip,
        b,
      ]),
    ).toBe(1)
    expect(await queryAs(db, b, 'select * from public.trips where id = $1', [trip])).toHaveLength(0)
    expect(
      await superSelect('select user_id from public.trip_members where trip_id = $1', [trip]),
    ).toEqual([{ user_id: a }])
  })

  it('owner não sai da viagem (ela ficaria sem owner)', async () => {
    const a = await signUp(db, 'a')
    const trip = await createTrip(db, a)
    expect(
      await mutateAs(db, a, 'delete from public.trip_members where trip_id = $1 and user_id = $2', [
        trip,
        a,
      ]),
    ).toBe(0)
    expect(
      await superSelect('select role from public.trip_members where trip_id = $1', [trip]),
    ).toEqual([{ role: 'owner' }])
  })
})

describe('constraints de trips', () => {
  it('rejeita end_date anterior a start_date', async () => {
    const a = await signUp(db, 'a')
    await expect(
      createTrip(db, a, { start_date: '2027-03-10', end_date: '2027-03-09' }),
    ).rejects.toMatchObject(CHECK_VIOLATION)
  })

  it('aceita viagem de um dia (end_date = start_date)', async () => {
    const a = await signUp(db, 'a')
    await expect(
      createTrip(db, a, { start_date: '2027-03-10', end_date: '2027-03-10' }),
    ).resolves.toEqual(expect.any(String))
  })

  it.each(['brl', 'BR', 'REAL', '12A', ''])('rejeita moeda inválida %j', async (currency) => {
    const a = await signUp(db, 'a')
    await expect(createTrip(db, a, { currency })).rejects.toMatchObject(CHECK_VIOLATION)
  })

  it('rejeita orçamento negativo', async () => {
    const a = await signUp(db, 'a')
    await expect(createTrip(db, a, { budget_cents: -1 })).rejects.toMatchObject(CHECK_VIOLATION)
  })

  it('rejeita título vazio ou com mais de 120 caracteres', async () => {
    const a = await signUp(db, 'a')
    await expect(createTrip(db, a, { title: '   ' })).rejects.toMatchObject(CHECK_VIOLATION)
    await expect(createTrip(db, a, { title: 'x'.repeat(121) })).rejects.toMatchObject(
      CHECK_VIOLATION,
    )
    await expect(createTrip(db, a, { title: 'x'.repeat(120) })).resolves.toEqual(expect.any(String))
  })

  it('cover_path precisa estar na pasta da própria viagem', async () => {
    const a = await signUp(db, 'a')
    const trip = await createTrip(db, a)
    const other = await createTrip(db, a)
    await expect(
      mutateAs(db, a, 'update public.trips set cover_path = $1 where id = $2', [
        `${other}/capa.jpg`,
        trip,
      ]),
    ).rejects.toMatchObject(CHECK_VIOLATION)
    expect(
      await mutateAs(db, a, 'update public.trips set cover_path = $1 where id = $2', [
        `${trip}/capa.jpg`,
        trip,
      ]),
    ).toBe(1)
  })

  it('moeda padrão é BRL', async () => {
    const a = await signUp(db, 'a')
    const trip = await asUser(db, a, async (tx) => {
      const result = await tx.query<{ currency: string }>(
        `insert into public.trips (title, destination, start_date, end_date)
         values ('Padrão', 'Recife', '2027-05-01', '2027-05-03') returning currency`,
      )
      return result.rows
    })
    expect(trip).toEqual([{ currency: 'BRL' }])
  })
})
