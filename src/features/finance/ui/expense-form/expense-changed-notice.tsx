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
      <strong className="font-medium">Esta despesa foi alterada por outra pessoa.</strong> Você vê a
      versão de quando abriu. Salvar troca a versão mais nova pela sua.
    </FormAlert>
  )
}
