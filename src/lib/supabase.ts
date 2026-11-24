import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/types/database'

export type TripbookClient = SupabaseClient<Database>

function readEnv(value: string | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

const url = readEnv(import.meta.env.VITE_SUPABASE_URL)
const anonKey = readEnv(import.meta.env.VITE_SUPABASE_ANON_KEY)

/**
 * Cliente Supabase do app, ou `null` quando o backend ainda não foi configurado
 * (faltam `VITE_SUPABASE_URL` e/ou `VITE_SUPABASE_ANON_KEY`).
 * Só a chave anon vai para o cliente; a RLS é a barreira de acesso.
 * PKCE: links de confirmação trazem um `code` de uso único em vez de tokens na URL.
 */
export const supabase: TripbookClient | null =
  url && anonKey ? createClient<Database>(url, anonKey, { auth: { flowType: 'pkce' } }) : null

export const isSupabaseConfigured = supabase !== null
