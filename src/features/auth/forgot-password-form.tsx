import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import type { AuthActionResult } from './auth-context'
import {
  forgotPasswordSchema,
  type ForgotPasswordFormInput,
  type ForgotPasswordFormValues,
} from './auth-schemas'

type ForgotPasswordFormProps = {
  onSubmit: (email: string) => Promise<AuthActionResult>
}

/** Pede o link de nova senha. Depois de enviar, mostra o aviso sem dizer se o e-mail tem conta. */
export function ForgotPasswordForm({ onSubmit }: ForgotPasswordFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormInput, unknown, ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  })

  const submit = handleSubmit(async ({ email }) => {
    setFormError(null)
    const result = await onSubmit(email)
    if (result.ok) setSentTo(email)
    else setFormError(result.message)
  })

  if (sentTo !== null) {
    return (
      <div role="status" className="space-y-3 text-[0.9375rem] leading-relaxed">
        <p>
          Se existir uma conta com <strong className="font-medium break-all">{sentTo}</strong>,
          enviamos um link para criar uma senha nova.
        </p>
        <p className="text-muted-foreground">
          Abra o link neste mesmo navegador. Não chegou? Confira o spam ou peça de novo em alguns
          minutos.
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setSentTo(null)
          }}
        >
          Usar outro e-mail
        </Button>
      </div>
    )
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      {formError ? <FormAlert>{formError}</FormAlert> : null}

      <FormField id="esqueci-email" label="E-mail da sua conta" error={errors.email?.message}>
        {(control) => (
          <Input
            {...control}
            {...register('email')}
            type="email"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
          />
        )}
      </FormField>

      <Button type="submit" size="lg" disabled={isSubmitting} className="mt-2 w-full">
        {isSubmitting ? 'Enviando…' : 'Enviar link'}
      </Button>
    </form>
  )
}
