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
  .min(1, 'Informe a data.')
  .refine((value) => parseDateOnly(value) !== null, 'Informe uma data válida.')

export const tripFormSchema = z
  .object({
    title: requiredText('Dê um título à viagem.'),
    destination: requiredText('Informe o destino.'),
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
      message: 'Esta moeda não usa centavos. Informe um valor inteiro (ex.: 150.000).',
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

// ---------------------------------------------------------------------------
// Capa
// ---------------------------------------------------------------------------

export const COVER_MAX_BYTES = 5 * 1024 * 1024

/** Tipos aceitos pelo bucket `trip-covers`, com a extensão usada no caminho. */
export const COVER_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

type CoverMimeType = keyof typeof COVER_EXTENSIONS

function isCoverMimeType(type: string): type is CoverMimeType {
  return Object.hasOwn(COVER_EXTENSIONS, type)
}

/** Extensão do arquivo de capa (`jpg`, `png`, `webp`) ou `null` se o tipo não for aceito. */
export function coverExtension(file: Pick<File, 'type'>): string | null {
  return isCoverMimeType(file.type) ? COVER_EXTENSIONS[file.type] : null
}

/** Mensagem de erro da capa, ou `null` quando o arquivo é aceito. */
export function validateCoverFile(file: Pick<File, 'type' | 'size'>): string | null {
  if (!isCoverMimeType(file.type)) return 'Escolha uma imagem JPEG, PNG ou WebP.'
  if (file.size > COVER_MAX_BYTES) return 'A imagem precisa ter no máximo 5 MB.'
  return null
}
