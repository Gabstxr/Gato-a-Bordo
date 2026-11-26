export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

/** Mesma chave usada pelo script inline de `index.html` (que evita o flash no carregamento). */
export const THEME_STORAGE_KEY = 'tripbook-theme'

/** Cor da barra do navegador (`<meta name="theme-color">`), igual ao `--background` de cada modo. */
export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#f5f0e8',
  dark: '#191a22',
}

export const DARK_QUERY = '(prefers-color-scheme: dark)'

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system'
}

/** Preferência guardada. Storage bloqueado ou valor inválido caem em `system`. */
export function readStoredPreference(): ThemePreference {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isThemePreference(value) ? value : 'system'
  } catch {
    return 'system'
  }
}

/** Guarda a preferência; devolve `false` se o storage não permitir (a escolha vale só na sessão). */
export function storePreference(preference: ThemePreference): boolean {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference)
    return true
  } catch {
    return false
  }
}

export function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (preference === 'system') return systemDark ? 'dark' : 'light'
  return preference
}

/** Duração máxima (ms) da classe `theme-transition`; a transição em si dura 200 ms (index.css). */
const TRANSITION_MS = 300
let transitionTimer: ReturnType<typeof setTimeout> | undefined

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * Aplica o tema no documento: classe `.dark`, `color-scheme` e `theme-color`.
 * Com `animate`, as cores mudam suavemente (nunca no carregamento; desligado com movimento reduzido).
 */
export function applyTheme(theme: ResolvedTheme, animate = false): void {
  const root = document.documentElement
  if (animate && !prefersReducedMotion()) {
    root.classList.add('theme-transition')
    clearTimeout(transitionTimer)
    transitionTimer = setTimeout(() => {
      root.classList.remove('theme-transition')
    }, TRANSITION_MS)
  }
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme])
}
