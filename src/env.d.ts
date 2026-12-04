/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL do projeto Supabase. Ausente = backend não configurado. */
  readonly VITE_SUPABASE_URL?: string
  /** Chave anon (pública, protegida pela RLS). Nunca a service_role. */
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** Chave pública da Maps JavaScript API (restrita por referrer). Ausente = destino em texto livre. */
  readonly VITE_GOOGLE_MAPS_API_KEY?: string
  /** Access Key pública do Unsplash. Ausente = a busca de capa não aparece. */
  readonly VITE_UNSPLASH_ACCESS_KEY?: string
  /** `true` mostra o login com o Google. Ausente = escondido. */
  readonly VITE_GOOGLE_SIGN_IN?: string
  /** Endereço da Central de cobrança para este app. Ausente = planos escondidos. */
  readonly VITE_BILLING_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
