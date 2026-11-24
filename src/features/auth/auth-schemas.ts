import { z } from 'zod'

export const PASSWORD_MIN = 8

const email = z
  .string()
  .trim()
  .min(1, 'Informe seu e-mail.')
  .pipe(z.email('Informe um e-mail válido, como nome@exemplo.com.'))

export const signInSchema = z.object({
  email,
  password: z.string().min(1, 'Informe sua senha.'),
})

export const signUpSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Informe como você quer ser chamado.')
    .max(80, 'Use no máximo 80 caracteres.'),
  email,
  password: z
    .string()
    .min(PASSWORD_MIN, `A senha precisa ter pelo menos ${String(PASSWORD_MIN)} caracteres.`),
})

export type SignInFormInput = z.input<typeof signInSchema>
export type SignInFormValues = z.output<typeof signInSchema>
export type SignUpFormInput = z.input<typeof signUpSchema>
export type SignUpFormValues = z.output<typeof signUpSchema>
