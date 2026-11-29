/**
 * Acesso ao Supabase LOCAL (`npx supabase start`, Docker) para testes que o PGlite não cobre:
 * várias conexões simultâneas, travas de linha reais e o servidor Realtime. Nunca o projeto real:
 * uma URL fora de localhost interrompe os testes.
 */
import { execSync } from 'node:child_process'

import postgres, { type ReservedSql, type Sql } from 'postgres'

const DEFAULT_DB_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const DEFAULT_API_URL = 'http://127.0.0.1:54321'
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

function assertLocal(url: string, variable: string): string {
  const { hostname } = new URL(url)
  if (!LOCAL_HOSTS.has(hostname)) {
    throw new Error(`${variable} aponta para "${hostname}". Só o Supabase local é aceito.`)
  }
  return url
}

export function localDbUrl(): string {
  return assertLocal(process.env.LOCAL_DB_URL ?? DEFAULT_DB_URL, 'LOCAL_DB_URL')
}

/**
 * API do Supabase local (Auth, REST, Realtime). A anon key vem de `LOCAL_SUPABASE_ANON_KEY` ou de
 * `npx supabase status -o json` (o CLI 3.x gera uma por instalação).
 */
export function localApi(): { url: string; anonKey: string } {
  const url = assertLocal(process.env.LOCAL_SUPABASE_URL ?? DEFAULT_API_URL, 'LOCAL_SUPABASE_URL')
  const fromEnv = process.env.LOCAL_SUPABASE_ANON_KEY
  if (fromEnv) return { url, anonKey: fromEnv }
  const output = execSync('npx supabase status -o json', {
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 60_000,
    encoding: 'utf8',
  })
  // O CLI pode escrever avisos ("Stopped services: ...") antes do JSON.
  const start = output.indexOf('{')
  if (start < 0) throw new Error('`npx supabase status` não devolveu JSON')
  const status: unknown = JSON.parse(output.slice(start))
  if (
    typeof status === 'object' &&
    status !== null &&
    'ANON_KEY' in status &&
    typeof status.ANON_KEY === 'string'
  ) {
    return { url, anonKey: status.ANON_KEY }
  }
  throw new Error('`npx supabase status` não trouxe a ANON_KEY. O Supabase local está rodando?')
}

/** Pool de conexões como `postgres` (superuser local). */
export function connect(): Sql {
  return postgres(localDbUrl(), { max: 6, onnotice: () => {} })
}

/** Confirma que o banco local responde e tem as migrations do app. */
export async function assertReady(sql: Sql): Promise<void> {
  try {
    const rows = await sql<{ ok: boolean }[]>`
      select to_regprocedure('public.accept_trip_invite(text)') is not null as ok`
    if (!rows[0]?.ok) throw new Error('migrations do app ausentes')
  } catch (error) {
    throw new Error(
      'Postgres local indisponível. Abra o Docker Desktop e rode `npx supabase start` antes de `npm run test:db-local`.',
      { cause: error },
    )
  }
}

/** Cria um usuário no Auth local (o trigger cria o profile). Devolve o id. */
export async function signUp(sql: Sql, label: string): Promise<string> {
  const email = `${label}.${crypto.randomUUID()}@concorrencia.test`
  const rows = await sql<{ id: string }[]>`
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated',
            'authenticated', ${email}, ${sql.json({ display_name: label })}, now(), now())
    returning id`
  const id = rows[0]?.id
  if (!id) throw new Error('signUp não devolveu id')
  return id
}

/** Uma conexão dedicada, para controlar transações e travas. */
export interface Session {
  sql: ReservedSql
  pid: number
  /** Abre uma transação como `userId` (papel authenticated, RLS ativa, `auth.uid()` = userId). */
  beginAs(userId: string): Promise<void>
  commit(): Promise<void>
  rollback(): Promise<void>
  release(): void
}

export async function session(pool: Sql): Promise<Session> {
  const sql = await pool.reserve()
  const rows = await sql<{ pid: number }[]>`select pg_backend_pid() as pid`
  const pid = rows[0]?.pid
  if (pid === undefined) throw new Error('sem pid')
  return {
    sql,
    pid,
    async beginAs(userId) {
      await sql`begin`
      await sql`set local role authenticated`
      await sql`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: 'authenticated' })}, true)`
    },
    async commit() {
      await sql`commit`
    },
    async rollback() {
      await sql`rollback`
    },
    release() {
      sql.release()
    },
  }
}

/** Uma transação curta como `userId`, com commit. */
export async function asUser<T>(pool: Sql, userId: string, fn: (sql: ReservedSql) => Promise<T>) {
  const s = await session(pool)
  try {
    await s.beginAs(userId)
    const result = await fn(s.sql)
    await s.commit()
    return result
  } catch (error) {
    await s.rollback().catch(() => {})
    throw error
  } finally {
    s.release()
  }
}

/** Espera até a conexão `pid` estar parada numa trava (wait_event_type = 'Lock'). */
export async function waitUntilBlocked(pool: Sql, pid: number, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const rows = await pool<{ waiting: boolean }[]>`
      select wait_event_type = 'Lock' as waiting from pg_stat_activity where pid = ${pid}`
    if (rows[0]?.waiting) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(`a conexão ${String(pid)} não ficou esperando a trava`)
}

/** Resultado de uma promessa como valor ou erro do Postgres (código e mensagem). */
export async function settle<T>(
  promise: Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; code: string; message: string }> {
  try {
    return { ok: true, value: await promise }
  } catch (error) {
    if (error instanceof postgres.PostgresError) {
      return { ok: false, code: error.code, message: error.message }
    }
    throw error
  }
}
