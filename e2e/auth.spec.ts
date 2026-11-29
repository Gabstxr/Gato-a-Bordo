import { ANA, freshUser } from './fixtures/users'
import { expect, signIn, test } from './support/test'

test.describe('Conta', () => {
  test('cadastro: cria a conta e já entra em Viagens', async ({ page }) => {
    const user = freshUser()
    await page.goto('/criar-conta')
    await page.getByLabel('Nome de exibição', { exact: true }).fill(user.displayName)
    await page.getByLabel('E-mail', { exact: true }).fill(user.email)
    await page.getByLabel('Senha', { exact: true }).fill(user.password)
    await page.getByRole('button', { name: 'Criar conta', exact: true }).click()

    // O Auth local não pede confirmação de e-mail: a sessão vem no cadastro.
    await expect(page).toHaveURL(/\/viagens$/)
  })

  test('login: entra com e-mail e senha', async ({ page }) => {
    await signIn(page, ANA)
  })

  test('login: senha errada mostra o erro e fica em /entrar', async ({ page }) => {
    await page.goto('/entrar')
    await page.getByLabel('E-mail', { exact: true }).fill(ANA.email)
    await page.getByLabel('Senha', { exact: true }).fill('senha-errada-123')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()

    await expect(page.locator('form').getByRole('alert')).toBeVisible()
    await expect(page).toHaveURL(/\/entrar$/)
  })

  test('rota protegida sem sessão leva a /entrar', async ({ page }) => {
    await page.goto('/viagens/nova')
    await expect(page).toHaveURL(/\/entrar\?para=/)
  })
})
