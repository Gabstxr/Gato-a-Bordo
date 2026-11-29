import { defineConfig, devices } from '@playwright/test'

import { LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_URL } from './e2e/support/local-supabase'

/** Porta própria: nunca reaproveita um `npm run dev` aberto, que pode estar no banco real. */
const PORT = 5174
const BASE_URL = `http://localhost:${String(PORT)}`

/**
 * E2E contra o Supabase local (`npx supabase start`) e o app em `vite`. Como rodar e o modo que
 * pula sem o Supabase local: docs/PENDENCIAS.md, item 1.4.
 */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: BASE_URL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --port ${String(PORT)} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 60_000,
    // Variáveis do processo vencem o .env.local no Vite: o app aponta só para o banco local.
    // Sem Google Maps e Unsplash, os campos de destino e capa ficam no modo texto/upload.
    env: {
      VITE_SUPABASE_URL: LOCAL_SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: LOCAL_SUPABASE_ANON_KEY,
      VITE_GOOGLE_MAPS_API_KEY: '',
      VITE_UNSPLASH_ACCESS_KEY: '',
    },
  },
})
