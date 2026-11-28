import { act, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { isChunkLoadError, reloadOnceOnChunkError } from '@/lib/chunk-error'
import { RouteErrorPage } from '@/pages/route-error-page'
import { fakeAuth } from '@/test/fake-auth'
import { waitForRouter } from '@/test/render-route'

import { AppShell } from './app-shell'

/** Mesmo esqueleto do router real (AppShell + errorElement da raiz), com rotas lazy controladas. */
function mount(children: RouteObject[], path = '/') {
  const router = createMemoryRouter(
    [{ element: <AppShell />, errorElement: <RouteErrorPage />, children }],
    { initialEntries: [path] },
  )
  render(
    <AuthContext.Provider value={fakeAuth('unconfigured')}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return router
}

const HOME: RouteObject = { index: true, element: <p>Página inicial</p> }

describe('rotas lazy', () => {
  it('troca de página: a anterior fica na tela com aria-busy até o chunk chegar', async () => {
    let finish: () => void = () => undefined
    const chunk = new Promise<void>((resolve) => {
      finish = resolve
    })
    const router = mount([
      HOME,
      {
        path: 'lenta',
        lazy: async () => {
          await chunk
          return { Component: () => <p>Página lenta</p> }
        },
      },
    ])
    await waitForRouter(router)
    const main = screen.getByRole('main')
    expect(main).toHaveAttribute('aria-busy', 'false')

    await act(async () => {
      void router.navigate('/lenta')
      await Promise.resolve()
    })
    expect(main).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByText('Página inicial')).toBeInTheDocument()

    finish()
    await waitForRouter(router)
    expect(screen.getByText('Página lenta')).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAttribute('aria-busy', 'false')
  })

  it('chunk que não baixa cai na página de erro, com aviso de app atualizado', async () => {
    const router = mount(
      [
        HOME,
        {
          path: 'quebrada',
          lazy: () =>
            Promise.reject(new TypeError('Failed to fetch dynamically imported module: /x.js')),
        },
      ],
      '/quebrada',
    )
    await waitForRouter(router)
    expect(screen.getByRole('heading', { name: 'Uma página se rasgou.' })).toBeInTheDocument()
    expect(screen.getByText('O app foi atualizado. Recarregue para continuar.')).toBeInTheDocument()
  })

  it('outro erro de rota mantém a mensagem genérica', async () => {
    const router = mount(
      [HOME, { path: 'falha', lazy: () => Promise.reject(new Error('boom')) }],
      '/falha',
    )
    await waitForRouter(router)
    expect(
      screen.getByText('Tente recarregar. Se o problema continuar, volte ao início.'),
    ).toBeInTheDocument()
  })
})

describe('isChunkLoadError', () => {
  it('reconhece as mensagens de Chrome, Safari e Firefox', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: x'))).toBe(
      true,
    )
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true)
    expect(isChunkLoadError(new Error('boom'))).toBe(false)
    expect(isChunkLoadError('Failed to fetch dynamically imported module')).toBe(false)
  })
})

describe('reloadOnceOnChunkError', () => {
  const reload = vi.fn()
  beforeEach(() => {
    sessionStorage.clear()
    vi.stubGlobal('location', { ...window.location, reload })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    reload.mockReset()
  })

  it('recarrega uma vez e, se falhar de novo logo depois, deixa o erro seguir', () => {
    reloadOnceOnChunkError()
    const first = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(first)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(first.defaultPrevented).toBe(true)

    const second = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(second)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(second.defaultPrevented).toBe(false)
  })
})
