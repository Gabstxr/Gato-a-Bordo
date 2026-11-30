/** Horário digitado à mão (`HH:MM`): leitura tolerante e a grade de opções do seletor. */

const MINUTES_PER_DAY = 24 * 60

/**
 * Lê o que a pessoa digitou e devolve `HH:MM`, ou `null` se não der para entender.
 * Aceita "9", "09", "9h", "9:30", "9h30", "9.30", "930", "0930" e "21:05".
 */
export function parseTimeText(text: string): string | null {
  const compact = text.trim().toLowerCase().replace(/\s+/g, '')
  if (compact === '') return null
  const separated = /^(\d{1,2})(?:[:h.](\d{2})?)?$/.exec(compact)
  const digits = /^(\d{3,4})$/.exec(compact)
  let hours: number
  let minutes: number
  if (separated) {
    hours = Number(separated[1])
    minutes = separated[2] === undefined ? 0 : Number(separated[2])
  } else if (digits?.[1] !== undefined) {
    hours = Number(digits[1].slice(0, -2))
    minutes = Number(digits[1].slice(-2))
  } else {
    return null
  }
  if (hours > 23 || minutes > 59) return null
  return formatTime(hours * 60 + minutes)
}

/** Minutos do dia (com volta) → `HH:MM`. */
export function formatTime(totalMinutes: number): string {
  const wrapped = ((totalMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
  const hours = Math.floor(wrapped / 60)
  const minutes = wrapped % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/** `HH:MM` → minutos do dia; `null` se o formato não for exato. */
export function minutesOf(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

/**
 * Horários de `step` em `step` minutos, um dia inteiro. Com `after`, a lista começa logo depois
 * dele e dá a volta (para o fim de uma atividade: 09:15, 09:30, …, 08:45, 09:00).
 */
export function timeOptions(step: number, after?: string): string[] {
  const start = after === undefined ? null : minutesOf(after)
  const first = start === null ? 0 : (Math.floor(start / step) + 1) * step
  const count = MINUTES_PER_DAY / step
  return Array.from({ length: count }, (_, index) => formatTime(first + index * step))
}
