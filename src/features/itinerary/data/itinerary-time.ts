/** Horários do roteiro (`HH:MM`): duração, atalhos, descrição acessível e ordem cronológica. */

const MINUTES_PER_DAY = 24 * 60
const TIME_PATTERN = /^(\d{2}):(\d{2})/

/** Atalhos de duração do formulário, em minutos. */
export const DURATION_SHORTCUTS: readonly { minutes: number; label: string }[] = [
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 h' },
  { minutes: 120, label: '2 h' },
  { minutes: 180, label: '3 h' },
]

/** `'09:30'` → 570; `null` para formato inválido. */
export function timeToMinutes(time: string | null): number | null {
  if (time === null) return null
  const match = TIME_PATTERN.exec(time)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

function minutesToTime(total: number): string {
  const wrapped = ((total % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
  const hours = Math.floor(wrapped / 60)
  const minutes = wrapped % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/**
 * Minutos entre início e fim; fim menor que o início vira o dia seguinte. `null` sem os dois
 * horários ou com fim igual ao início (duração zero não é um intervalo).
 */
export function durationMinutes(startsAt: string | null, endsAt: string | null): number | null {
  const start = timeToMinutes(startsAt)
  const end = timeToMinutes(endsAt)
  if (start === null || end === null || start === end) return null
  return end > start ? end - start : end + MINUTES_PER_DAY - start
}

/** "45 min", "2 h", "1 h 30". */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${String(minutes)} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${String(hours)} h` : `${String(hours)} h ${String(rest).padStart(2, '0')}`
}

/** Soma minutos a um início: `23:00` + 120 = `01:00` com `nextDay`. `null` sem início válido. */
export function addMinutesToTime(
  startsAt: string,
  minutes: number,
): { time: string; nextDay: boolean } | null {
  const start = timeToMinutes(startsAt)
  if (start === null) return null
  return { time: minutesToTime(start + minutes), nextDay: start + minutes >= MINUTES_PER_DAY }
}

/** Dados da coluna de horário da lista. */
export interface TimeColumn {
  /** Início em destaque; `null` = sem horário. */
  start: string | null
  /** "até 17:00" */
  until: string | null
  nextDay: boolean
  /** "2 h" */
  duration: string | null
  /** Texto para leitor de tela. */
  spoken: string
}

export function describeTime(startsAt: string | null, endsAt: string | null): TimeColumn {
  if (startsAt === null) {
    return {
      start: null,
      until: null,
      nextDay: false,
      duration: null,
      spoken: 'sem horário definido',
    }
  }
  if (endsAt === null || endsAt === startsAt) {
    return {
      start: startsAt,
      until: null,
      nextDay: false,
      duration: null,
      spoken: `às ${startsAt}`,
    }
  }
  const nextDay = endsAt < startsAt
  const minutes = durationMinutes(startsAt, endsAt)
  return {
    start: startsAt,
    until: `até ${endsAt}`,
    nextDay,
    duration: minutes === null ? null : formatDuration(minutes),
    spoken: `das ${startsAt} às ${endsAt}${nextDay ? ' do dia seguinte' : ''}`,
  }
}

interface Timed {
  id: string
  startsAt: string | null
}

/**
 * Ordem cronológica de um dia (ids). Os itens com início são ordenados por horário (estável: em
 * empate, vale a ordem atual) e ocupam, em ordem, os mesmos lugares que ocupavam; os itens sem
 * horário não saem do lugar.
 */
export function orderByTime(items: readonly Timed[]): string[] {
  const timed = items
    .map((item, index) => ({ item, index, minutes: timeToMinutes(item.startsAt) }))
    .filter((entry): entry is typeof entry & { minutes: number } => entry.minutes !== null)
  const sorted = [...timed].sort((a, b) => a.minutes - b.minutes || a.index - b.index)
  const ids = items.map((item) => item.id)
  timed.forEach((slot, order) => {
    const replacement = sorted[order]
    if (replacement) ids[slot.index] = replacement.item.id
  })
  return ids
}

/** A ordem atual contraria os horários (algum item com início vem depois de um mais tarde). */
export function hasTimeConflict(items: readonly Timed[]): boolean {
  const wanted = orderByTime(items)
  return items.some((item, index) => item.id !== wanted[index])
}
