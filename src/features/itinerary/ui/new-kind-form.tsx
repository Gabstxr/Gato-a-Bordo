import { useState } from 'react'

import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ITINERARY_KIND_LABEL_MAX } from '@/features/itinerary/ui/itinerary-form-schema'

type NewKindFormProps = {
  onSubmit: (label: string) => void
  onCancel: () => void
}

/** Nome de um tipo de atividade criado pelo grupo ("Piquenique"), dentro do modal pequeno. */
export function NewKindForm({ onSubmit, onCancel }: NewKindFormProps) {
  const [label, setLabel] = useState('')
  const [error, setError] = useState<string | null>(null)

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        // O modal fica fora do formulário do item, mas o submit não pode subir para a página.
        event.preventDefault()
        event.stopPropagation()
        const trimmed = label.trim()
        if (trimmed === '') {
          setError('Dê um nome ao tipo.')
          return
        }
        onSubmit(trimmed)
      }}
    >
      <FormField
        id="roteiro-tipo-novo"
        label="Nome do tipo"
        hint="Ex.: Piquenique, Show, Mergulho."
        error={error ?? undefined}
      >
        {(field) => (
          <Input
            {...field}
            value={label}
            onChange={(event) => {
              setLabel(event.target.value)
              if (error) setError(null)
            }}
            maxLength={ITINERARY_KIND_LABEL_MAX}
            autoComplete="off"
            // O modal abre a partir do select; o próximo passo natural é digitar.
            data-autofocus
          />
        )}
      </FormField>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit">Criar tipo</Button>
      </div>
    </form>
  )
}
