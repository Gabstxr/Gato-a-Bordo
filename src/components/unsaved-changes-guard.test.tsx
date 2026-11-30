import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { createMemoryRouter, Link, MemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { SKIP_UNSAVED_GUARD } from '@/lib/skip-unsaved-guard'

import { UnsavedChangesGuard } from './unsaved-changes-guard'

function Form({ submitting = false }: { submitting?: boolean }) {
  const [text, setText] = useState('')
  return (
    <>
      <label htmlFor="campo">Campo</label>
      <input
        id="campo"
        value={text}
        onChange={(event) => {
          setText(event.target.value)
        }}
      />
      <UnsavedChangesGuard when={text !== ''} submitting={submitting} />
      <Link to="/lista">Cancelar</Link>
      <Link to="?aba=2">Mesma página</Link>
      <Link to="/lista" state={SKIP_UNSAVED_GUARD}>
        Excluído
      </Link>
    </>
  )
}

function renderInDataRouter(submitting = false) {
  const router = createMemoryRouter(
    [
      { path: '/form', element: <Form submitting={submitting} /> },
      { path: '/lista', element: <p>Lista</p> },
    ],
    { initialEntries: ['/form'] },
  )
  render(<RouterProvider router={router} />)
  return router
}

describe('UnsavedChangesGuard', () => {
  it('sem alterações, sai direto', async () => {
    const user = userEvent.setup()
    renderInDataRouter()
    await user.click(screen.getByRole('link', { name: 'Cancelar' }))
    expect(screen.getByText('Lista')).toBeInTheDocument()
  })

  it('com alterações, pergunta; "Continuar editando" fica e mantém o texto', async () => {
    const user = userEvent.setup()
    renderInDataRouter()
    await user.type(screen.getByLabelText('Campo'), 'abc')
    await user.click(screen.getByRole('link', { name: 'Cancelar' }))

    expect(screen.getByRole('dialog', { name: 'Sair sem salvar?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continuar editando' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Campo')).toHaveValue('abc')
  })

  it('com alterações, "Sair sem salvar" segue para a rota', async () => {
    const user = userEvent.setup()
    renderInDataRouter()
    await user.type(screen.getByLabelText('Campo'), 'abc')
    await user.click(screen.getByRole('link', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Sair sem salvar' }))
    expect(screen.getByText('Lista')).toBeInTheDocument()
  })

  it('mudança só de busca na mesma página não pergunta', async () => {
    const user = userEvent.setup()
    const router = renderInDataRouter()
    await user.type(screen.getByLabelText('Campo'), 'abc')
    await user.click(screen.getByRole('link', { name: 'Mesma página' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(router.state.location.search).toBe('?aba=2')
  })

  it('pede o aviso do navegador ao fechar a aba só com alterações', async () => {
    const user = userEvent.setup()
    renderInDataRouter()
    const clean = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)

    await user.type(screen.getByLabelText('Campo'), 'abc')
    const dirty = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirty)
    expect(dirty.defaultPrevented).toBe(true)
  })

  it('navegação marcada com SKIP_UNSAVED_GUARD passa direto', async () => {
    const user = userEvent.setup()
    renderInDataRouter()
    await user.type(screen.getByLabelText('Campo'), 'abc')
    await user.click(screen.getByRole('link', { name: 'Excluído' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Lista')).toBeInTheDocument()
  })

  it('enviando: a rota passa, mas fechar a aba ainda pede confirmação', async () => {
    const user = userEvent.setup()
    renderInDataRouter(true)
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)

    await user.type(screen.getByLabelText('Campo'), 'abc')
    await user.click(screen.getByRole('link', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Lista')).toBeInTheDocument()
  })

  it('fora de um data router não quebra', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <Form />
      </MemoryRouter>,
    )
    await user.type(screen.getByLabelText('Campo'), 'abc')
    expect(screen.getByLabelText('Campo')).toHaveValue('abc')
  })
})
