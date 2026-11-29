/**
 * Usuários de teste dos E2E. Só existem no Supabase local: o global setup cria as contas pelo
 * Auth local (cadastro comum, sem service_role). Senha de teste, sem uso em nenhum outro lugar.
 */
export type TestUser = { email: string; password: string; displayName: string }

const PASSWORD = 'gato-e2e-local-2026'

export const ANA: TestUser = {
  email: 'ana@e2e.tripbook.test',
  password: PASSWORD,
  displayName: 'Ana E2E',
}

export const BRUNO: TestUser = {
  email: 'bruno@e2e.tripbook.test',
  password: PASSWORD,
  displayName: 'Bruno E2E',
}

export const SEED_USERS: readonly TestUser[] = [ANA, BRUNO]

/** Conta nova para o teste de cadastro: um e-mail por execução. */
export function freshUser(): TestUser {
  const id = `${String(Date.now())}-${String(Math.floor(Math.random() * 1e6))}`
  return { email: `cadastro-${id}@e2e.tripbook.test`, password: PASSWORD, displayName: 'Cadu E2E' }
}
