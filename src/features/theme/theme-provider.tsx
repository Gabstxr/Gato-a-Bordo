import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { ThemeContext, type ThemeContextValue } from './theme-context'
import {
  applyTheme,
  DARK_QUERY,
  readStoredPreference,
  resolveTheme,
  storePreference,
  THEME_STORAGE_KEY,
  systemPrefersDark,
  type ThemePreference,
} from './theme'

/** Guarda a preferência de tema, segue o sistema em `system` e aplica a classe `.dark` no <html>. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference)
  const [systemDark, setSystemDark] = useState(systemPrefersDark)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const list = window.matchMedia(DARK_QUERY)
    const onChange = () => {
      setSystemDark(list.matches)
    }
    list.addEventListener('change', onChange)
    return () => {
      list.removeEventListener('change', onChange)
    }
  }, [])

  // Outra aba mudou a preferência: acompanha.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === THEME_STORAGE_KEY) {
        setPreferenceState(readStoredPreference())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const theme = resolveTheme(preference, systemDark)

  // Só anima as trocas feitas depois do primeiro desenho (o script de index.html já aplicou o tema).
  const firstApply = useRef(true)
  useEffect(() => {
    applyTheme(theme, !firstApply.current)
    firstApply.current = false
  }, [theme])

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    storePreference(next)
  }, [])

  const toggle = useCallback(() => {
    setPreference(theme === 'dark' ? 'light' : 'dark')
  }, [setPreference, theme])

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, theme, setPreference, toggle }),
    [preference, theme, setPreference, toggle],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
