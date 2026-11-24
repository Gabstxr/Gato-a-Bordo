import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import type { SignInResult } from './auth-context'
import { signInSchema, type SignInFormInput, type SignInFormValues } from './auth-schemas'

type SignInFormProps = {
  onSubmit: (values: SignInFormValues) => Promise<SignInResult>
}

/** Formulário de login (e-mail + senha). Não conhece o Supabase: recebe `onSubmit`. */
export function SignInForm({ onSubmit }: SignInFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInFormInput, unknown, SignInFormValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await onSubmit(values)
    if (!result.ok) setFormError(result.message)
  })

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      {formError ? <FormAlert>{formError}</FormAlert> : null}

      <FormField id="entrar-email" label="E-mail" error={errors.email?.message}>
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

      <FormField id="entrar-senha" label="Senha" error={errors.password?.message}>
        {(control) => (
          <Input
            {...control}
            {...register('password')}
            type="password"
            autoComplete="current-password"
          />
        )}
      </FormField>

      <Button type="submit" size="lg" disabled={isSubmitting} className="mt-2 w-full">
        {isSubmitting ? 'Entrando…' : 'Entrar'}
      </Button>
    </form>
  )
}
