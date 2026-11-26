import { createContext } from 'react'

import type { ResolvedTheme, ThemePreference } from './theme'

export interface ThemeContextValue {
  /** O que a pessoa escolheu (`system` até escolher). */
  preference: ThemePreference
  /** O tema em vigor agora. */
  theme: ResolvedTheme
  setPreference: (preference: ThemePreference) => void
  /** Alterna entre claro e escuro a partir do tema em vigor. */
  toggle: () => void
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)
