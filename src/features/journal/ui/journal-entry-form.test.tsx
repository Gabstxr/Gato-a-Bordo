import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { JournalEntryForm, type JournalSubmitResult } from './journal-entry-form'

const WINDOW = { min: '2025-11-16', max: '2027-11-18' }
const VALUES = { day: '2026-11-17', title: '', body: 'Texto' }

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:teste')
  URL.revokeObjectURL = vi.fn()
})

function deferred() {
  let resolve: (value: JournalSubmitResult) => void = () => {}
  const promise = new Promise<JournalSubmitResult>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('JournalEntryForm: envio', () => {
  it('mostra o progresso das fotos, desabilita o botão e bloqueia o duplo envio', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const pending = deferred()
    const onSubmit = vi.fn<Parameters<typeof JournalEntryForm>[0]['onSubmit']>(
      (_values, photos) => {
        photos.onProgress(2, 4)
        return pending.promise
      },
    )
    render(
      <MemoryRouter>
        <JournalEntryForm
          initialValues={VALUES}
          editing={false}
          dayWindow={WINDOW}
          existingPhotos={[]}
          submitLabel="Guardar no diário"
          submittingLabel="Guardando…"
          cancelTo="/voltar"
          onSubmit={onSubmit}
        />
      </MemoryRouter>,
    )

    const button = screen.getByRole('button', { name: 'Guardar no diário' })
    await user.click(button)

    const busy = await screen.findByRole('button', { name: 'Enviando fotos 2 de 4…' })
    expect(busy).toBeDisabled()
    await user.click(busy)
    await user.keyboard('{Enter}')
    expect(onSubmit).toHaveBeenCalledTimes(1)

    pending.resolve({ ok: true })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Guardar no diário' })).toBeEnabled()
    })
  })

  it('erro do envio aparece como alerta e o botão volta a funcionar', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(() =>
      Promise.resolve<JournalSubmitResult>({ ok: false, message: 'Deu ruim.' }),
    )
    render(
      <MemoryRouter>
        <JournalEntryForm
          initialValues={VALUES}
          editing={false}
          dayWindow={WINDOW}
          existingPhotos={[]}
          submitLabel="Guardar no diário"
          submittingLabel="Guardando…"
          cancelTo="/voltar"
          onSubmit={onSubmit}
        />
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('button', { name: 'Guardar no diário' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Deu ruim.')
    expect(screen.getByRole('button', { name: 'Guardar no diário' })).toBeEnabled()
  })

  it('o campo de dia tem rótulo e erro ligado por aria-describedby', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => Promise.resolve<JournalSubmitResult>({ ok: true }))
    render(
      <MemoryRouter>
        <JournalEntryForm
          initialValues={{ ...VALUES, day: '2030-01-01' }}
          editing={false}
          dayWindow={WINDOW}
          existingPhotos={[]}
          submitLabel="Guardar"
          submittingLabel="Guardando…"
          cancelTo="/voltar"
          onSubmit={onSubmit}
        />
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    const day = screen.getByLabelText('Dia')
    await waitFor(() => {
      expect(day).toHaveAttribute('aria-invalid', 'true')
    })
    expect(day.getAttribute('aria-describedby')).toContain('diario-dia-erro')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('editando, o dia gravado fora da janela continua válido', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => Promise.resolve<JournalSubmitResult>({ ok: true }))
    render(
      <MemoryRouter>
        <JournalEntryForm
          initialValues={{ ...VALUES, day: '2030-01-01' }}
          editing
          dayWindow={WINDOW}
          existingPhotos={[]}
          submitLabel="Salvar"
          submittingLabel="Salvando…"
          cancelTo="/voltar"
          onSubmit={onSubmit}
        />
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
  })
})
