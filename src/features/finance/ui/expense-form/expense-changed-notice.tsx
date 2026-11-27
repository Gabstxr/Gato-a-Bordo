import { useState } from 'react'

import { FormAlert } from '@/components/form-alert'

/**
 * Aviso discreto no formulário de edição: outra pessoa salvou esta despesa depois que ela foi
 * aberta. O formulário não é sobrescrito; quem edita decide se salva por cima.
 */
export function ExpenseChangedNotice({ updatedAt }: { updatedAt: string }) {
  const [openedAt] = useState(updatedAt)
  if (openedAt === updatedAt) return null
  return (
    <FormAlert tone="warning" className="mb-6">
      <strong className="font-medium">Esta despesa foi alterada por outra pessoa.</strong> O que
      você está vendo no formulário é a versão de quando você abriu a tela; salvar substitui a
      versão mais nova.
    </FormAlert>
  )
}
