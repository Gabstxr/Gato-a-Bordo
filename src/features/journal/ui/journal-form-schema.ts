import { z } from 'zod'

import type { JournalInput } from '@/features/journal/data/journal-api'
import type { JournalEntryView } from '@/features/journal/data/journal-mapper'
import { buildTripDays, formatDayHeading } from '@/features/itinerary/data/itinerary-days'
import { parseDateOnly, toDateOnly } from '@/lib/dates'

/** Limites iguais aos do banco (checks de `journal_entries`). */
export const JOURNAL_TITLE_MAX = 120
export const JOURNAL_BODY_MAX = 10000

export interface JournalDayWindow {
  /** `YYYY-MM-DD` */
  min: string
  /** `YYYY-MM-DD` */
  max: string
}

/**
 * Esquema do formulário; `window` (as datas da viagem) limita o dia, como o banco. Na edição,
 * `unchangedDay` (o dia gravado) continua valendo mesmo que as datas da viagem tenham mudado:
 * o banco só confere o dia quando ele muda.
 */
export function createJournalFormSchema(window: JournalDayWindow | null, unchangedDay?: string) {
  return z.object({
    day: z
      .string()
      .min(1, 'Escolha o dia.')
      .refine((value) => parseDateOnly(value) !== null, 'Escolha um dia válido.')
      .refine(
        (value) =>
          window === null || value === unchangedDay || (value >= window.min && value <= window.max),
        'Escolha um dia da viagem.',
      ),
    title: z
      .string()
      .trim()
      .max(JOURNAL_TITLE_MAX, `O título pode ter até ${String(JOURNAL_TITLE_MAX)} caracteres.`),
    body: z
      .string()
      .trim()
      .min(1, 'Escreva a memória.')
      .max(JOURNAL_BODY_MAX, `O texto pode ter até ${String(JOURNAL_BODY_MAX)} caracteres.`),
  })
}

export type JournalFormValues = z.infer<ReturnType<typeof createJournalFormSchema>>

export function emptyJournalValues(day: string): JournalFormValues {
  return { day, title: '', body: '' }
}

export function valuesFromEntry(entry: JournalEntryView): JournalFormValues {
  return { day: entry.day, title: entry.title ?? '', body: entry.body }
}

/** Valores validados no formato da API (título vazio vira `null`). */
export function toJournalInput(values: JournalFormValues): JournalInput {
  return { day: values.day, title: values.title === '' ? null : values.title, body: values.body }
}

/**
 * Dia inicial do formulário: o `?dia=` pedido, se estiver na janela; senão hoje, limitado à
 * janela (antes do início vale o `min`; depois do fim, o `max`). Sem janela, hoje.
 */
export function defaultJournalDay(
  requested: string | null,
  window: JournalDayWindow | null,
  today: Date,
): string {
  const inWindow = (day: string) =>
    parseDateOnly(day) !== null && (window === null || (day >= window.min && day <= window.max))
  if (requested !== null && inWindow(requested)) return requested
  const now = toDateOnly(today)
  if (window === null) return now
  if (now < window.min) return window.min
  return now > window.max ? window.max : now
}

/**
 * Opções do campo Dia: cada dia da viagem ("Dia 2 · sex., 18 de dez."). Na edição, um dia gravado
 * que ficou fora das datas (a viagem mudou) continua na lista, no lugar certo da ordem.
 * Vazio sem janela (datas inválidas): o formulário cai no campo de data comum.
 */
export function journalDayOptions(
  window: JournalDayWindow | null,
  savedDay?: string,
): { day: string; label: string }[] {
  if (window === null) return []
  const options = buildTripDays(window.min, window.max).map(({ day, number }) => ({
    day,
    label: formatDayHeading(day, number),
  }))
  if (savedDay !== undefined && !options.some((option) => option.day === savedDay)) {
    options.push({ day: savedDay, label: `${formatDayHeading(savedDay, null)} (fora das datas)` })
    options.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
  }
  return options
}
