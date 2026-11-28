import { z } from 'zod'

import { parseDateOnly } from '@/lib/dates'
import { currencyFractionDigits, parseMoneyToCents } from '@/lib/money'

export const TRIP_CURRENCIES = ['BRL', 'USD', 'EUR', 'GBP', 'ARS', 'CLP', 'PEN', 'UYU'] as const
export type TripCurrency = (typeof TRIP_CURRENCIES)[number]

export const CURRENCY_LABELS: Record<TripCurrency, string> = {
  BRL: 'Real brasileiro (BRL)',
  USD: 'Dólar americano (USD)',
  EUR: 'Euro (EUR)',
  GBP: 'Libra esterlina (GBP)',
  ARS: 'Peso argentino (ARS)',
  CLP: 'Peso chileno (CLP)',
  PEN: 'Sol peruano (PEN)',
  UYU: 'Peso uruguaio (UYU)',
}

const TEXT_MAX = 120

function requiredText(emptyMessage: string) {
  return z
    .string()
    .trim()
    .min(1, emptyMessage)
    .max(TEXT_MAX, `Use no máximo ${String(TEXT_MAX)} caracteres.`)
}

/** `true` se nenhum dos campos indicados tem erro (para refinamentos entre campos). */
function fieldsAreValid(
  issues: ReadonlyArray<{ path?: ReadonlyArray<PropertyKey> | undefined }>,
  fields: readonly string[],
): boolean {
  return issues.every((issue) => {
    const field = issue.path?.[0]
    return typeof field !== 'string' || !fields.includes(field)
  })
}

const dateOnly = z
  .string()
  .min(1, 'Escolha a data.')
  .refine((value) => parseDateOnly(value) !== null, 'Escolha uma data válida.')

export const tripFormSchema = z
  .object({
    title: requiredText('Dê um título à viagem.'),
    destination: requiredText('Digite o destino.'),
    startDate: dateOnly,
    endDate: dateOnly,
    currency: z.enum(TRIP_CURRENCIES, { error: 'Escolha uma moeda da lista.' }),
    /** Orçamento digitado em pt-BR ("1.234,56"); vazio = sem orçamento. */
    budget: z.string().transform((value, ctx) => {
      if (value.trim() === '') return null
      const cents = parseMoneyToCents(value)
      if (cents === null) {
        ctx.addIssue({
          code: 'custom',
          message: 'Use só números, com vírgula para os centavos (ex.: 1.500,00).',
        })
        return z.NEVER
      }
      return cents
    }),
  })
  .refine((values) => values.endDate >= values.startDate, {
    path: ['endDate'],
    message: 'A data de fim não pode ser anterior à de início.',
    // Roda mesmo com erro em outros campos, desde que as duas datas sejam válidas.
    when: (payload) => fieldsAreValid(payload.issues, ['startDate', 'endDate']),
  })
  .refine(
    (values) =>
      values.budget === null ||
      currencyFractionDigits(values.currency) > 0 ||
      values.budget % 100 === 0,
    {
      path: ['budget'],
      message: 'Esta moeda não usa centavos. Digite um valor inteiro (ex.: 150.000).',
      when: (payload) => fieldsAreValid(payload.issues, ['budget', 'currency']),
    },
  )
  .transform(({ budget, ...values }) => ({ ...values, budgetCents: budget }))

/** Valores dos campos como o formulário os guarda (strings). */
export type TripFormInput = z.input<typeof tripFormSchema>
/** Valores validados, prontos para gravar (orçamento em centavos). */
export type TripFormValues = z.output<typeof tripFormSchema>

export const TRIP_FORM_DEFAULTS: TripFormInput = {
  title: '',
  destination: '',
  startDate: '',
  endDate: '',
  currency: 'BRL',
  budget: '',
}
