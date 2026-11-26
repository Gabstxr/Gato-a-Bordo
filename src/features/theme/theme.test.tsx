import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ThemeProvider } from './theme-provider'
import { THEME_COLORS, THEME_STORAGE_KEY } from './theme'
import { ThemeToggle } from './theme-toggle'
import { useTheme } from './use-theme'

type Listener = () => void

/** `matchMedia` falso: controla `prefers-color-scheme` e dispara `change`. */
function mockSystemTheme(initialDark: boolean) {
  let dark = initialDark
  const listeners = new Set<Listener>()
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      return dark
    },
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
  }))
  return {
    set(next: boolean) {
      dark = next
      listeners.forEach((listener) => {
        listener()
      })
    },
  }
}

function renderToggle() {
  return render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>,
  )
}

function ThemeSelectProbe() {
  const { setPreference } = useTheme()
  return (
    <button
      type="button"
      onClick={() => {
        setPreference('system')
      }}
    >
      sistema
    </button>
  )
}

const root = document.documentElement

beforeEach(() => {
  window.localStorage.clear()
  root.classList.remove('dark', 'theme-transition')
  root.style.colorScheme = ''
  document.head.insertAdjacentHTML('beforeend', '<meta name="theme-color" content="#f5f0e8">')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.querySelector('meta[name="theme-color"]')?.remove()
})

describe('tema', () => {
  it('sem preferência salva, segue o sistema claro', () => {
    mockSystemTheme(false)
    renderToggle()
    expect(root).not.toHaveClass('dark')
    expect(screen.getByRole('button', { name: 'Ativar modo escuro' })).toBeInTheDocument()
  })

  it('sem preferência salva, segue o sistema escuro e atualiza o theme-color', () => {
    mockSystemTheme(true)
    renderToggle()
    expect(root).toHaveClass('dark')
    expect(root.style.colorScheme).toBe('dark')
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      THEME_COLORS.dark,
    )
    expect(screen.getByRole('button', { name: 'Ativar modo claro' })).toBeInTheDocument()
  })

  it('reage à mudança do sistema enquanto a preferência é "system"', () => {
    const system = mockSystemTheme(false)
    renderToggle()
    act(() => {
      system.set(true)
    })
    expect(root).toHaveClass('dark')
    act(() => {
      system.set(false)
    })
    expect(root).not.toHaveClass('dark')
  })

  it('alterna, aplica a classe e guarda a escolha', async () => {
    mockSystemTheme(false)
    const user = userEvent.setup()
    renderToggle()
    await user.click(screen.getByRole('button', { name: 'Ativar modo escuro' }))
    expect(root).toHaveClass('dark')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    await user.click(screen.getByRole('button', { name: 'Ativar modo claro' }))
    expect(root).not.toHaveClass('dark')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      THEME_COLORS.light,
    )
  })

  it('a preferência salva vence o sistema e a escolha explícita ignora mudanças dele', () => {
    const system = mockSystemTheme(true)
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light')
    renderToggle()
    expect(root).not.toHaveClass('dark')
    act(() => {
      system.set(false)
      system.set(true)
    })
    expect(root).not.toHaveClass('dark')
  })

  it('sincroniza com outra aba pelo evento storage', () => {
    mockSystemTheme(false)
    renderToggle()
    expect(root).not.toHaveClass('dark')
    act(() => {
      window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY }))
    })
    expect(root).toHaveClass('dark')
  })

  it('o seletor de aparência volta a seguir o sistema', async () => {
    mockSystemTheme(false)
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    const user = userEvent.setup()
    render(
      <ThemeProvider>
        <ThemeSelectProbe />
      </ThemeProvider>,
    )
    expect(root).toHaveClass('dark')
    await user.click(screen.getByRole('button', { name: 'sistema' }))
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system')
    expect(root).not.toHaveClass('dark')
  })

  it('anima a troca de tema só depois do carregamento inicial', async () => {
    mockSystemTheme(false)
    vi.stubGlobal('matchMedia', (query: string) => ({
      media: query,
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    const user = userEvent.setup()
    renderToggle()
    expect(root).not.toHaveClass('theme-transition')
    await user.click(screen.getByRole('button', { name: 'Ativar modo escuro' }))
    expect(root).toHaveClass('theme-transition')
    await waitFor(() => {
      expect(root).not.toHaveClass('theme-transition')
    })
  })

  it('valor inválido guardado cai em "system"', () => {
    mockSystemTheme(true)
    window.localStorage.setItem(THEME_STORAGE_KEY, 'roxo')
    renderToggle()
    expect(root).toHaveClass('dark')
  })

  it('storage indisponível: lê como "system" e alterna sem erro', async () => {
    mockSystemTheme(false)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('bloqueado', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('bloqueado', 'SecurityError')
    })
    const user = userEvent.setup()
    renderToggle()
    expect(root).not.toHaveClass('dark')
    await user.click(screen.getByRole('button', { name: 'Ativar modo escuro' }))
    expect(root).toHaveClass('dark')
  })

  it('sem matchMedia (ambiente antigo), assume claro', () => {
    vi.stubGlobal('matchMedia', undefined)
    renderToggle()
    expect(root).not.toHaveClass('dark')
  })
})
