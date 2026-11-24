import { useContext } from 'react'

import { AuthContext, type AuthContextValue } from './auth-context'

/** Estado de autenticação atual. Precisa estar dentro de um `AuthProvider`. */
export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth precisa estar dentro de <AuthProvider>.')
  return value
}
