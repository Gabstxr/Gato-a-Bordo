import { ANA, BRUNO } from './fixtures/users'
import { createTrip, expect, signIn, test, uniqueTitle } from './support/test'

test.describe('Convite e despesa dividida', () => {
  test('Ana convida Bruno, ele entra e Ana divide uma despesa entre os dois', async ({
    browser,
    page,
  }) => {
    // Ana cria a viagem e gera o link de convite em Pessoas.
    await signIn(page, ANA)
    const tripId = await createTrip(page, {
      title: uniqueTitle('Serra'),
      destination: 'Gramado, Brasil',
    })
    await page.goto(`/viagens/${tripId}/pessoas`)
    await page.getByRole('button', { name: 'Gerar link de convite', exact: true }).click()
    const linkField = page.getByLabel('Link do convite', { exact: true })
    await expect(linkField).toHaveValue(/\/convite#[0-9a-f]{64}$/)
    const inviteLink = await linkField.inputValue()

    // Bruno, em outra sessão do navegador, abre o link e entra na viagem.
    const brunoContext = await browser.newContext()
    try {
      const brunoPage = await brunoContext.newPage()
      await signIn(brunoPage, BRUNO)
      await brunoPage.goto(inviteLink)
      await brunoPage.getByRole('button', { name: 'Entrar na viagem', exact: true }).click()
      await expect(brunoPage).toHaveURL(new RegExp(`/viagens/${tripId}$`))
    } finally {
      await brunoContext.close()
    }

    // Ana registra R$ 100,00 dividido igualmente: R$ 50,00 para cada um.
    await page.goto(`/viagens/${tripId}/financeiro`)
    await page.getByRole('link', { name: 'Registrar despesa' }).click()
    await expect(page).toHaveURL(new RegExp(`/viagens/${tripId}/financeiro/nova$`))

    const description = uniqueTitle('Jantar')
    await page.getByLabel('Descrição', { exact: true }).fill(description)
    await page.getByLabel('Valor (BRL)', { exact: true }).fill('100,00')
    await expect(page.getByRole('radio', { name: /^Igual/ })).toBeChecked()

    const split = page.getByRole('group', { name: 'Quem divide' })
    await expect(split.getByRole('checkbox', { name: `${ANA.displayName} (você)` })).toBeChecked()
    await expect(split.getByRole('checkbox', { name: BRUNO.displayName })).toBeChecked()
    for (const name of [ANA.displayName, BRUNO.displayName]) {
      await expect(split.getByRole('listitem').filter({ hasText: name })).toContainText(
        /R\$\s50,00/,
      )
    }

    await page.getByRole('button', { name: 'Registrar despesa', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/viagens/${tripId}/financeiro$`))
    await expect(page.getByText(description)).toBeVisible()
  })
})
