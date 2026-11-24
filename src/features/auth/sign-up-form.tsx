import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import type { SignUpResult } from './auth-context'
import {
  PASSWORD_MIN,
  signUpSchema,
  type SignUpFormInput,
  type SignUpFormValues,
} from './auth-schemas'

type SignUpFormProps = {
  onSubmit: (values: SignUpFormValues) => Promise<SignUpResult>
  /** Chamado quando a conta foi criada mas precisa de confirmação por e-mail. */
  onNeedsConfirmation: (email: string) => void
}

/** Formulário de cadastro: nome de exibição, e-mail e senha. */
export function SignUpForm({ onSubmit, onNeedsConfirmation }: SignUpFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpFormInput, unknown, SignUpFormValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { displayName: '', email: '', password: '' },
  })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await onSubmit(values)
    if (!result.ok) {
      setFormError(result.message)
      return
    }
    if (result.needsEmailConfirmation) onNeedsConfirmation(values.email)
  })

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      {formError ? <FormAlert>{formError}</FormAlert> : null}

      <FormField
        id="conta-nome"
        label="Nome de exibição"
        hint="É assim que as pessoas das suas viagens vão ver você."
        error={errors.displayName?.message}
      >
        {(control) => <Input {...control} {...register('displayName')} autoComplete="nickname" />}
      </FormField>

      <FormField id="conta-email" label="E-mail" error={errors.email?.message}>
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

      <FormField
        id="conta-senha"
        label="Senha"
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

      <Button type="submit" size="lg" disabled={isSubmitting} className="mt-2 w-full">
        {isSubmitting ? 'Criando conta…' : 'Criar conta'}
      </Button>
    </form>
  )
}
