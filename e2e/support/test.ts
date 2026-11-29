import { test as base, expect, type Page } from '@playwright/test'

import type { TestUser } from '../fixtures/users'
import { SKIP_REASON_ENV } from './local-supabase'

/**
 * `test` dos E2E: uma fixture automática pula o teste, com o motivo, quando o global setup não
 * achou o Supabase local. Use sempre este `test`, não o de `@playwright/test`.
 */
export const test = base.extend<{ requireLocalSupabase: void }>({
  requireLocalSupabase: [
    // O Playwright lê as fixtures do padrão de desestruturação: o `{}` vazio é obrigatório.
    // oxlint-disable-next-line no-empty-pattern
    async ({}, use, testInfo) => {
      const reason = process.env[SKIP_REASON_ENV]
      testInfo.skip(Boolean(reason), reason)
      await use()
    },
    { auto: true },
  ],
})

export { expect }

/** Entra pela tela /entrar e espera a lista de viagens. */
export async function signIn(page: Page, user: TestUser): Promise<void> {
  await page.goto('/entrar')
  await page.getByLabel('E-mail', { exact: true }).fill(user.email)
  await page.getByLabel('Senha', { exact: true }).fill(user.password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL(/\/viagens$/)
}

type NewTrip = { title: string; destination: string }

/** Cria uma viagem (dias 10 a 20 do mês aberto no calendário) e devolve o id da URL. */
export async function createTrip(page: Page, trip: NewTrip): Promise<string> {
  await page.goto('/viagens/nova')
  await page.getByLabel('Título', { exact: true }).fill(trip.title)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)

  await page.getByRole('button', { name: /^Datas/ }).click()
  const calendar = page.getByRole('dialog', { name: 'Escolher as datas da viagem' })
  // Rótulos do react-day-picker em pt-BR: "…, 10 de maio de 2027". No desktop há dois meses.
  await calendar
    .getByRole('button', { name: /(^| )10 de / })
    .first()
    .click()
  await calendar
    .getByRole('button', { name: /(^| )20 de / })
    .first()
    .click()
  await expect(calendar).toBeHidden()

  await page.getByRole('button', { name: 'Criar viagem', exact: true }).click()
  await expect(page).toHaveURL(/\/viagens\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { level: 1, name: trip.title })).toBeVisible()

  const id = new URL(page.url()).pathname.split('/').pop()
  if (!id) throw new Error('A URL da viagem criada não tem id.')
  return id
}

/** Título único por execução: os dados ficam no banco local entre rodadas. */
export function uniqueTitle(prefix: string): string {
  return `${prefix} ${String(Date.now())}`
}
