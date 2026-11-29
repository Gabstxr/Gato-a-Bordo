import { execSync } from 'node:child_process'

/**
 * Backend dos E2E: sempre o Supabase LOCAL (`npx supabase start`), nunca o projeto real.
 *
 * `E2E_SUPABASE_URL` e `E2E_SUPABASE_ANON_KEY` trocam os padrões (ver `npx supabase status`).
 * A anon key padrão é a chave de demonstração que o Supabase CLI usa em toda instalação local:
 * pública, assinada com o JWT secret de exemplo e sem valor fora da máquina. Uma URL que não seja
 * localhost interrompe o Playwright antes de qualquer teste.
 */
const DEFAULT_URL = 'http://127.0.0.1:54321'
const DEFAULT_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWQREV-x-4pRowQ5w'

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

function readLocalUrl(): string {
  const url = process.env.E2E_SUPABASE_URL ?? DEFAULT_URL
  const { hostname } = new URL(url)
  if (!LOCAL_HOSTS.has(hostname)) {
    throw new Error(
      `E2E_SUPABASE_URL aponta para "${hostname}". Os E2E só rodam contra o Supabase local (127.0.0.1 ou localhost).`,
    )
  }
  return url
}

export const LOCAL_SUPABASE_URL = readLocalUrl()
/**
 * Chave anon do Supabase local. Versões novas do CLI geram uma chave própria por instalação, então,
 * sem `E2E_SUPABASE_ANON_KEY`, ela é lida de `npx supabase status -o json`. Se o CLI não responder
 * (Supabase parado), fica a chave de demonstração e o global setup pula os testes.
 */
function readAnonKey(): string {
  const fromEnv = process.env.E2E_SUPABASE_ANON_KEY
  if (fromEnv) return fromEnv
  try {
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
      return status.ANON_KEY
    }
  } catch {
    // Supabase local parado ou CLI ausente: segue com a chave de demonstração.
  }
  return DEFAULT_ANON_KEY
}

export const LOCAL_SUPABASE_ANON_KEY = readAnonKey()

/** Variável que o global setup preenche quando o Supabase local não responde. */
export const SKIP_REASON_ENV = 'E2E_SKIP_REASON'
