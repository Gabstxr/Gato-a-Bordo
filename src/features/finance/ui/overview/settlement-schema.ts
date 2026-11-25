import { z } from 'zod'

import { MAX_CENTS } from '@/features/finance'
import { parseDateOnly } from '@/lib/dates'
import { formatCents, parseMoneyToCents } from '@/lib/money'

export const SETTLEMENT_NOTE_MAX = 200

export type SettlementSchemaOptions = {
  /** Moeda da viagem (só para formatar a mensagem do limite). */
  currency: string
  /**
   * Valor pré-preenchido por uma sugestão do motor. É o único valor acima de `MAX_CENTS` aceito
   * (só se o usuário não o alterar; `createSettlements` o fatia em várias linhas). Um valor
   * digitado diferente fica limitado a `MAX_CENTS`.
   */
  suggestedCents: number | null
  /** Janela de datas aceita (mesma dos triggers do banco); `null` = sem limite. */
  dateWindow: { min: string; max: string } | null
}

export function createSettlementFormSchema({
  currency,
  suggestedCents,
  dateWindow,
}: SettlementSchemaOptions) {
  return z
    .object({
      fromUserId: z.string().min(1, 'Escolha quem pagou.'),
      toUserId: z.string().min(1, 'Escolha quem recebeu.'),
      /** Digitado em pt-BR ("1.234,56"); vira centavos inteiros. */
      amount: z.string().transform((value, ctx) => {
        const cents = parseMoneyToCents(value)
        if (cents === null || cents <= 0) {
          ctx.addIssue({
            code: 'custom',
            message: 'Informe um valor maior que zero, com vírgula para os centavos (ex.: 150,00).',
          })
          return z.NEVER
        }
        if (cents > MAX_CENTS && cents !== suggestedCents) {
          ctx.addIssue({
            code: 'custom',
            message: `O valor passa do limite de ${formatCents(MAX_CENTS, currency)}.`,
          })
          return z.NEVER
        }
        return cents
      }),
      paidAt: z
        .string()
        .min(1, 'Informe a data.')
        .refine((value) => parseDateOnly(value) !== null, 'Informe uma data válida.')
        .refine(
          (value) => dateWindow === null || (value >= dateWindow.min && value <= dateWindow.max),
          dateWindow
            ? `Use uma data entre ${dateLabel(dateWindow.min)} e ${dateLabel(dateWindow.max)}.`
            : 'Informe uma data válida.',
        ),
      note: z
        .string()
        .trim()
        .max(SETTLEMENT_NOTE_MAX, `Use no máximo ${String(SETTLEMENT_NOTE_MAX)} caracteres.`),
    })
    .refine((values) => values.fromUserId !== values.toUserId, {
      path: ['toUserId'],
      message: 'Quem paga e quem recebe precisam ser pessoas diferentes.',
    })
}

function dateLabel(value: string): string {
  const [year, month, day] = value.split('-')
  return `${day ?? ''}/${month ?? ''}/${year ?? ''}`
}

export type SettlementFormSchema = ReturnType<typeof createSettlementFormSchema>
export type SettlementFormInput = z.input<SettlementFormSchema>
export type SettlementFormValues = z.output<SettlementFormSchema>
