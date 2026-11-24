/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL do projeto Supabase. Ausente = backend não configurado. */
  readonly VITE_SUPABASE_URL?: string
  /** Chave anon (pública, protegida pela RLS). Nunca a service_role. */
  readonly VITE_SUPABASE_ANON_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
