import { z } from 'zod'

export const PASSWORD_MIN = 8

const email = z
  .string()
  .trim()
  .min(1, 'Digite seu e-mail.')
  .pipe(z.email('Digite um e-mail válido, como nome@exemplo.com.'))

export const signInSchema = z.object({
  email,
  password: z.string().min(1, 'Digite sua senha.'),
})

const newPassword = z
  .string()
  .min(PASSWORD_MIN, `A senha precisa ter pelo menos ${String(PASSWORD_MIN)} caracteres.`)

export const forgotPasswordSchema = z.object({ email })

/**
 * Senha nova com confirmação. Na Conta (`requireCurrent`) pede também a senha atual; no link de
 * recuperação, não.
 */
export function passwordChangeSchema(requireCurrent: boolean) {
  return z
    .object({ currentPassword: z.string(), password: newPassword, confirm: z.string() })
    .superRefine((values, ctx) => {
      if (requireCurrent && values.currentPassword.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['currentPassword'],
          message: 'Digite sua senha atual.',
        })
      }
      if (values.confirm !== values.password) {
        ctx.addIssue({
          code: 'custom',
          path: ['confirm'],
          message: 'As duas senhas não são iguais.',
        })
      }
    })
}

export const signUpSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Diga como você quer ser chamado.')
    .max(80, 'Use no máximo 80 caracteres.'),
  email,
  password: newPassword,
})

export type SignInFormInput = z.input<typeof signInSchema>
export type SignInFormValues = z.output<typeof signInSchema>
export type SignUpFormInput = z.input<typeof signUpSchema>
export type SignUpFormValues = z.output<typeof signUpSchema>
export type ForgotPasswordFormInput = z.input<typeof forgotPasswordSchema>
export type ForgotPasswordFormValues = z.output<typeof forgotPasswordSchema>
export type PasswordChangeFormInput = z.input<ReturnType<typeof passwordChangeSchema>>
export type PasswordChangeFormValues = z.output<ReturnType<typeof passwordChangeSchema>>
