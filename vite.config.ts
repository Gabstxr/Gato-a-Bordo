/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // O Supabase (auth, banco, storage, realtime) é usado já na primeira tela e muda pouco:
        // chunk próprio, que o navegador mantém em cache entre deploys do app.
        codeSplitting: {
          groups: [{ name: 'supabase', test: /[\\/]node_modules[\\/]@supabase[\\/]/ }],
        },
      },
    },
  },
  test: {
    // Interface: jsdom. Testes de banco (supabase/tests) declaram `// @vitest-environment node`.
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'supabase/tests/**/*.test.ts'],
    // PGlite inicializa um Postgres em WASM: os testes de banco precisam de mais tempo.
    testTimeout: 30_000,
    restoreMocks: true,
  },
})
