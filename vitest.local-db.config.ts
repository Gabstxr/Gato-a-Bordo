import { defineConfig } from 'vitest/config'

/**
 * Testes contra o Postgres do Supabase local (`npx supabase start`, Docker): concorrência com
 * várias conexões. Ficam fora do `npm test`; rodam com `npm run test:db-local`.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['supabase/local-tests/**/*.test.ts'],
    testTimeout: 30_000,
    // Um arquivo por vez: os cenários medem travas e não devem disputar o pool.
    fileParallelism: false,
  },
})
