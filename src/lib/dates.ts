/**
 * Utilitários de datas "somente dia" (colunas `date` do banco, formato `YYYY-MM-DD`).
 * As datas são interpretadas no fuso local, sem conversão de horário.
 */

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const MS_PER_DAY = 24 * 60 * 60 * 1000

const rangeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const longDayFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

/**
 * Converte `YYYY-MM-DD` em Date local (meia-noite).
 * Retorna `null` se o formato for inválido ou a data não existir (ex.: 2027-02-31).
 */
export function parseDateOnly(value: string): Date | null {
  const match = DATE_ONLY_PATTERN.exec(value)
  if (!match) return null
  const [, year, month, day] = match
  if (year === undefined || month === undefined || day === undefined) return null
  const y = Number(year)
  const m = Number(month) - 1
  const d = Number(day)
  const date = new Date(y, m, d)
  // O construtor "corrige" datas impossíveis (31/02 → 03/03); rejeitamos em vez de aceitar.
  if (date.getFullYear() !== y || date.getMonth() !== m || date.getDate() !== d) return null
  return date
}

/** Converte uma Date em `YYYY-MM-DD` no fuso local. */
export function toDateOnly(date: Date): string {
  const year = String(date.getFullYear())
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Ex.: "3 – 10 de mai. de 2027". */
export function formatDateRange(start: string, end: string): string {
  const startDate = parseDateOnly(start)
  const endDate = parseDateOnly(end)
  if (!startDate || !endDate || endDate < startDate) return ''
  return rangeFormatter.formatRange(startDate, endDate)
}

/**
 * Número de dias da viagem, contando o dia de início e o de fim.
 * Retorna `null` se alguma data for inválida ou se o fim for anterior ao início.
 */
export function tripDurationDays(start: string, end: string): number | null {
  const startDate = parseDateOnly(start)
  const endDate = parseDateOnly(end)
  if (!startDate || !endDate) return null
  const startUtc = Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate())
  const endUtc = Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate())
  if (endUtc < startUtc) return null
  return Math.round((endUtc - startUtc) / MS_PER_DAY) + 1
}

/**
 * Dias de `today` até `target` (ambos `YYYY-MM-DD`): positivo no futuro, 0 hoje, negativo no
 * passado. `null` se alguma data for inválida.
 */
export function daysBetween(today: string, target: string): number | null {
  const from = parseDateOnly(today)
  const to = parseDateOnly(target)
  if (!from || !to) return null
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((toUtc - fromUtc) / MS_PER_DAY)
}

const instantFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

const instantWithYearFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/**
 * Instante ISO 8601 no fuso local, ex.: "24 de nov., 14:30". Inclui o ano quando o instante
 * não é do ano de `now`. Vazio se for inválido.
 */
export function formatInstant(value: string, now: Date = new Date()): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.getFullYear() === now.getFullYear()
    ? instantFormatter.format(date)
    : instantWithYearFormatter.format(date)
}

/** Ex.: "1 dia", "8 dias". */
export function formatDuration(days: number): string {
  return days === 1 ? '1 dia' : `${String(days)} dias`
}

/** Ex.: "quarta-feira, 19 de novembro". */
export function formatLongDay(date: Date): string {
  return longDayFormatter.format(date)
}

/** Saudação pela hora local. */
export function getGreeting(date: Date): string {
  const hour = date.getHours()
  if (hour >= 5 && hour < 12) return 'Bom dia'
  if (hour >= 12 && hour < 18) return 'Boa tarde'
  return 'Boa noite'
}

function shiftYears(date: Date, years: number): Date {
  const year = date.getFullYear() + years
  const month = date.getMonth()
  const lastDay = new Date(year, month + 1, 0).getDate()
  return new Date(year, month, Math.min(date.getDate(), lastDay))
}

/**
 * Janela de datas aceita para despesas e acertos: de 1 ano antes do início a 1 ano depois do fim
 * da viagem (igual aos triggers do banco; 29/02 vira 28/02 em ano não bissexto, como o Postgres).
 * Retorna `null` se alguma data for inválida.
 */
export function tripDateWindow(start: string, end: string): { min: string; max: string } | null {
  const startDate = parseDateOnly(start)
  const endDate = parseDateOnly(end)
  if (!startDate || !endDate) return null
  return { min: toDateOnly(shiftYears(startDate, -1)), max: toDateOnly(shiftYears(endDate, 1)) }
}
