import { Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import type { DeleteTripResult } from './trips-api'

const DELETE_ERRORS: Record<Exclude<DeleteTripResult, { ok: true }>['reason'], string> = {
  not_owner: 'Esta viagem já não existe ou só o dono pode excluí-la.',
  network: 'Sem conexão com o servidor. Confira sua internet e tente de novo.',
  server: 'Não conseguimos excluir a viagem. Tente de novo.',
}

interface DeleteTripSectionProps {
  tripTitle: string
  onDelete: () => Promise<DeleteTripResult>
  /** Chamado depois de excluir (a página sai da viagem). */
  onDeleted: () => void
}

/**
 * Excluir viagem (só o dono): fechado por padrão; pede o nome da viagem para confirmar.
 * Apaga tudo dela para todos os membros, sem desfazer.
 */
export function DeleteTripSection({ tripTitle, onDelete, onDeleted }: DeleteTripSectionProps) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const openerRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  // Ao abrir, o foco vai para o campo; ao cancelar, volta ao botão que abriu.
  useEffect(() => {
    if (open) inputRef.current?.focus()
    else if (wasOpen.current) openerRef.current?.focus()
    wasOpen.current = open
  }, [open])

  function close() {
    setOpen(false)
    setTyped('')
    setFieldError(null)
    setFormError(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (deleting) return
    setFormError(null)
    if (typed.trim().normalize('NFC') !== tripTitle.trim().normalize('NFC')) {
      setFieldError('Digite o nome da viagem exatamente como aparece acima.')
      return
    }
    setFieldError(null)
    setDeleting(true)
    const result = await onDelete()
    if (result.ok) {
      onDeleted()
      return
    }
    setFormError(DELETE_ERRORS[result.reason])
    setDeleting(false)
  }

  return (
    <section aria-labelledby="trip-delete-title" className="mt-12 border-t border-border pt-8">
      <h3 id="trip-delete-title" className="eyebrow font-sans">
        Excluir viagem
      </h3>
      <p className="mt-3 text-[0.9375rem] leading-relaxed">
        A viagem some para todos: pessoas, despesas, lugares, roteiro, diário e fotos. Não dá para
        desfazer.
      </p>
      {open ? (
        <form noValidate onSubmit={handleSubmit} className="mt-4 flex max-w-md flex-col gap-5">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <FormField
            id="excluir-viagem-nome"
            label="Nome da viagem"
            hint={`Para confirmar, digite: ${tripTitle}`}
            error={fieldError ?? undefined}
          >
            {(control) => (
              <Input
                {...control}
                ref={inputRef}
                autoComplete="off"
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value)
                }}
              />
            )}
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              size="lg"
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 active:bg-destructive/80"
            >
              <Trash2 aria-hidden="true" />
              {deleting ? 'Excluindo…' : 'Excluir viagem'}
            </Button>
            <Button type="button" variant="ghost" size="lg" disabled={deleting} onClick={close}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <Button
          ref={openerRef}
          type="button"
          variant="outline"
          className="mt-3"
          onClick={() => {
            setOpen(true)
          }}
        >
          <Trash2 aria-hidden="true" />
          Excluir viagem…
        </Button>
      )}
    </section>
  )
}
