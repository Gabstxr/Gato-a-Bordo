import { useContext } from 'react'

import { ThemeContext, type ThemeContextValue } from './theme-context'

/** Tema atual e como mudá-lo. Precisa estar dentro de um `ThemeProvider`. */
export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme precisa estar dentro de <ThemeProvider>.')
  return value
}
