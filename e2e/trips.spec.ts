import { ANA } from './fixtures/users'
import { createTrip, expect, signIn, test, uniqueTitle } from './support/test'

test.describe('Viagens', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, ANA)
  })

  test('cria uma viagem e ela aparece em Viagens', async ({ page }) => {
    const title = uniqueTitle('Lisboa')
    await createTrip(page, { title, destination: 'Lisboa, Portugal' })

    await page.goto('/viagens')
    await expect(page.getByText(title).first()).toBeVisible()
  })

  test('edita título e orçamento da viagem', async ({ page }) => {
    const tripId = await createTrip(page, {
      title: uniqueTitle('Porto'),
      destination: 'Porto, Portugal',
    })
    const newTitle = uniqueTitle('Porto e Braga')

    await page.getByRole('link', { name: 'Editar viagem' }).click()
    await expect(page).toHaveURL(new RegExp(`/viagens/${tripId}/editar$`))

    const titleField = page.getByLabel('Título', { exact: true })
    await titleField.fill(newTitle)
    await page.getByLabel(/^Orçamento/).fill('1.500,00')
    await page.getByRole('button', { name: 'Salvar mudanças', exact: true }).click()

    await expect(page).toHaveURL(new RegExp(`/viagens/${tripId}$`))
    await expect(page.getByRole('heading', { level: 1, name: newTitle })).toBeVisible()
    await expect(page.getByText(/R\$\s1\.500,00/).first()).toBeVisible()
  })
})
