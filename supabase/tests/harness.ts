/**
 * Harness dos testes de banco.
 *
 * Usa PGlite (PostgreSQL real compilado para WASM) e, ANTES das migrations, cria um
 * STUB MÍNIMO do ambiente Supabase — apenas o necessário para as migrations e políticas
 * rodarem. NÃO é o Supabase real: não há GoTrue, Storage API, PostgREST, nem os
 * papéis/schemas completos. Diferenças conhecidas estão comentadas em SUPABASE_STUB_SQL.
 *
 * Importante: o usuário da conexão do PGlite é superuser e IGNORA RLS. Toda verificação de
 * permissão passa por `asUser`/`asAnon`, que fazem `SET LOCAL ROLE` dentro de uma transação.
 */
import { readdir, readFile } from 'node:fs/promises'
import { PGlite, type Transaction } from '@electric-sql/pglite'

const MIGRATIONS_DIR = new URL('../migrations/', import.meta.url)

/**
 * Stub do ambiente Supabase (somente para teste).
 * - Papéis anon/authenticated/service_role (NOLOGIN), como no Supabase.
 * - auth.users reduzida a (id, email, raw_user_meta_data) e auth.uid() lendo a claim `sub`
 *   do mesmo jeito que a função real (request.jwt.claim.sub ou request.jwt.claims->>'sub').
 * - Default privileges em public equivalentes aos do Supabase (ALL em tabelas/sequences,
 *   EXECUTE em funções para anon/authenticated/service_role).
 * - storage.buckets/storage.objects reduzidas, com RLS habilitada em objects, e
 *   storage.foldername() com a mesma lógica da função real.
 */
const SUPABASE_STUB_SQL = /* sql */ `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  -- auth -----------------------------------------------------------------------
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  create function auth.uid() returns uuid
  language sql stable
  as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
  $$;

  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  -- public: privilégios padrão do Supabase ------------------------------------
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public
    grant execute on functions to anon, authenticated, service_role;

  -- storage --------------------------------------------------------------------
  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null unique,
    owner uuid,
    public boolean not null default false,
    file_size_limit bigint,
    allowed_mime_types text[],
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid, -- obsoleto no Supabase; use owner_id
    owner_id text,
    created_at timestamptz not null default now(),
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;

  create function storage.foldername(name text) returns text[]
  language plpgsql
  as $$
  declare
    _parts text[];
  begin
    select string_to_array(name, '/') into _parts;
    return _parts[1 : array_length(_parts, 1) - 1];
  end
  $$;

  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  grant select on storage.buckets to anon, authenticated, service_role;
  grant execute on function storage.foldername(text) to anon, authenticated, service_role;

  -- realtime ---------------------------------------------------------------------
  -- Forma reduzida do schema do Supabase Realtime. Diferenças conhecidas: messages não é
  -- particionada por inserted_at e não há o servidor Realtime (a autorização dele é
  -- simulada fazendo SELECT como o usuário com realtime.topic definido). Os grants são os
  -- mais amplos possíveis para que só a RLS decida.
  create schema realtime;
  create table realtime.messages (
    topic text not null,
    extension text not null,
    payload jsonb,
    event text,
    private boolean default false,
    updated_at timestamp not null default now(),
    inserted_at timestamp not null default now(),
    id uuid not null default gen_random_uuid() primary key
  );
  alter table realtime.messages enable row level security;

  create function realtime.topic() returns text
  language sql stable
  as $$ select nullif(current_setting('realtime.topic', true), '')::text $$;

  -- Mesmo corpo da função real (SECURITY INVOKER; erros viram WARNING).
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void
  language plpgsql
  as $$
  begin
    begin
      execute format('set local realtime.topic to %L', topic);
      insert into realtime.messages (payload, event, topic, private, extension)
      values (payload, event, topic, private, 'broadcast');
    exception
      when others then
        raise warning 'ErrorSendingBroadcastMessage: %', sqlerrm;
    end;
  end;
  $$;

  grant usage on schema realtime to anon, authenticated, service_role;
  grant select, insert, update, delete on realtime.messages to anon, authenticated, service_role;
  grant execute on function realtime.topic() to anon, authenticated, service_role;

  create publication supabase_realtime;
`

export interface TestDbOptions {
  /** SQL executado logo depois do stub (ex.: remover parte do schema realtime). */
  afterStub?: string
  /** SQL executado imediatamente antes da migration com esse nome de arquivo. */
  beforeMigration?: Record<string, string>
}

/** Cria um banco novo com o stub do Supabase e todas as migrations aplicadas em ordem. */
export async function createTestDb(options: TestDbOptions = {}): Promise<PGlite> {
  const db = await PGlite.create()
  try {
    await db.exec(SUPABASE_STUB_SQL)
    if (options.afterStub !== undefined) await db.exec(options.afterStub)

    const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort()
    if (files.length === 0) throw new Error('Nenhuma migration encontrada em supabase/migrations')

    for (const file of files) {
      const before = options.beforeMigration?.[file]
      if (before !== undefined) await db.exec(before)
      const sql = await readFile(new URL(file, MIGRATIONS_DIR), 'utf8')
      try {
        await db.exec(sql)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        throw new Error(`Falha ao aplicar a migration ${file}: ${message}`, { cause: error })
      }
    }
  } catch (error) {
    await db.close()
    throw error
  }
  return db
}

/** Executa `fn` numa transação como o usuário autenticado `userId` (RLS ativa). */
export function asUser<T>(
  db: PGlite,
  userId: string,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec('set local role authenticated')
    await tx.query(
      `select set_config('request.jwt.claim.sub', $1, true),
              set_config('request.jwt.claim.role', 'authenticated', true)`,
      [userId],
    )
    return fn(tx)
  })
}

/** Executa `fn` numa transação como visitante sem sessão (papel anon, RLS ativa). */
export function asAnon<T>(db: PGlite, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec('set local role anon')
    await tx.query(
      `select set_config('request.jwt.claim.sub', '', true),
              set_config('request.jwt.claim.role', 'anon', true)`,
    )
    return fn(tx)
  })
}

/** Atalho: roda uma query como `userId` e devolve as linhas. */
export async function queryAs<T>(
  db: PGlite,
  userId: string,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return asUser(db, userId, async (tx) => (await tx.query<T>(sql, params)).rows)
}

/** Atalho: roda uma query como anon e devolve as linhas. */
export async function queryAsAnon<T>(
  db: PGlite,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return asAnon(db, async (tx) => (await tx.query<T>(sql, params)).rows)
}

/** Atalho: executa um comando de escrita como `userId` e devolve o número de linhas afetadas. */
export async function mutateAs(
  db: PGlite,
  userId: string,
  sql: string,
  params: unknown[] = [],
): Promise<number> {
  return asUser(db, userId, async (tx) => (await tx.query(sql, params)).affectedRows ?? 0)
}

function firstRow<T>(rows: T[], what: string): T {
  const row = rows[0]
  if (row === undefined) throw new Error(`Nenhuma linha retornada: ${what}`)
  return row
}

let userCounter = 0

/**
 * Simula um cadastro no Auth (insere em auth.users como superuser, disparando o trigger de
 * profile). Devolve o id do usuário.
 */
export async function signUp(
  db: PGlite,
  label: string,
  metadata: Record<string, string> = {},
): Promise<string> {
  userCounter += 1
  const email = `${label}.${userCounter}@example.test`
  const result = await db.query<{ id: string }>(
    'insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id',
    [email, JSON.stringify(metadata)],
  )
  return firstRow(result.rows, 'signUp').id
}

export interface TripInput {
  title?: string
  destination?: string
  start_date?: string
  end_date?: string
  currency?: string
  budget_cents?: number | null
}

/** Cria uma viagem como `userId` (via RLS) e devolve o id. */
export async function createTrip(
  db: PGlite,
  userId: string,
  input: TripInput = {},
): Promise<string> {
  const rows = await queryAs<{ id: string }>(
    db,
    userId,
    `insert into public.trips (title, destination, start_date, end_date, currency, budget_cents)
     values ($1, $2, $3, $4, $5, $6)
     returning id`,
    [
      input.title ?? 'Viagem de teste',
      input.destination ?? 'Lisboa',
      input.start_date ?? '2027-01-10',
      input.end_date ?? '2027-01-20',
      input.currency ?? 'BRL',
      input.budget_cents ?? null,
    ],
  )
  return firstRow(rows, 'createTrip').id
}

export interface CreatedInvite {
  invite_id: string
  token: string
  expires_at: string
}

/** Owner `ownerId` cria um convite pela RPC create_trip_invite (permissões reais). */
export async function createInvite(
  db: PGlite,
  ownerId: string,
  tripId: string,
  role: 'editor' | 'viewer',
): Promise<CreatedInvite> {
  const rows = await queryAs<CreatedInvite>(
    db,
    ownerId,
    'select invite_id, token, expires_at from public.create_trip_invite($1, $2)',
    [tripId, role],
  )
  return firstRow(rows, 'createInvite')
}

/** `userId` aceita o convite pela RPC accept_trip_invite e recebe o trip_id. */
export async function acceptInvite(db: PGlite, userId: string, token: string): Promise<string> {
  const rows = await queryAs<{ trip_id: string }>(
    db,
    userId,
    'select public.accept_trip_invite($1) as trip_id',
    [token],
  )
  return firstRow(rows, 'acceptInvite').trip_id
}

/**
 * Adiciona `userId` à viagem pelo único caminho da API: o owner `ownerId` cria um convite
 * e `userId` o aceita. Falha se `ownerId` não for owner da viagem.
 */
export async function addMember(
  db: PGlite,
  ownerId: string,
  tripId: string,
  userId: string,
  role: 'editor' | 'viewer',
): Promise<void> {
  const invite = await createInvite(db, ownerId, tripId, role)
  await acceptInvite(db, userId, invite.token)
}
