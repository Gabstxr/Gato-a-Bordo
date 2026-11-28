import { zodResolver } from '@hookform/resolvers/zod'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import type { AuthActionResult } from './auth-context'
import {
  PASSWORD_MIN,
  passwordChangeSchema,
  type PasswordChangeFormInput,
  type PasswordChangeFormValues,
} from './auth-schemas'

type PasswordChangeFormProps = {
  /** Conta: pede a senha atual. Link de recuperação: não. */
  requireCurrent: boolean
  submitLabel: string
  onSubmit: (values: PasswordChangeFormValues) => Promise<AuthActionResult>
  /** Chamado depois de trocar com sucesso; o formulário volta vazio. */
  onDone: () => void
}

/** Senha nova com confirmação (e, na Conta, a senha atual). Não conhece o Supabase. */
export function PasswordChangeForm({
  requireCurrent,
  submitLabel,
  onSubmit,
  onDone,
}: PasswordChangeFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const schema = useMemo(() => passwordChangeSchema(requireCurrent), [requireCurrent])
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordChangeFormInput, unknown, PasswordChangeFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', password: '', confirm: '' },
  })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await onSubmit(values)
    if (!result.ok) {
      setFormError(result.message)
      return
    }
    reset()
    onDone()
  })

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      {formError ? <FormAlert>{formError}</FormAlert> : null}

      {requireCurrent ? (
        <FormField id="senha-atual" label="Senha atual" error={errors.currentPassword?.message}>
          {(control) => (
            <Input
              {...control}
              {...register('currentPassword')}
              type="password"
              autoComplete="current-password"
            />
          )}
        </FormField>
      ) : null}

      <FormField
        id="senha-nova"
        label="Senha nova"
        hint={`Pelo menos ${String(PASSWORD_MIN)} caracteres.`}
        error={errors.password?.message}
      >
        {(control) => (
          <Input
            {...control}
            {...register('password')}
            type="password"
            autoComplete="new-password"
          />
        )}
      </FormField>

      <FormField id="senha-confirmar" label="Repita a senha nova" error={errors.confirm?.message}>
        {(control) => (
          <Input
            {...control}
            {...register('confirm')}
            type="password"
            autoComplete="new-password"
          />
        )}
      </FormField>

      <Button type="submit" size="lg" disabled={isSubmitting} className="mt-2 w-full sm:w-auto">
        {isSubmitting ? 'Salvando…' : submitLabel}
      </Button>
    </form>
  )
}
