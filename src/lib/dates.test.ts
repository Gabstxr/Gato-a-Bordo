import { describe, expect, it } from 'vitest'

import {
  daysBetween,
  formatDateRange,
  formatDuration,
  formatInstant,
  getGreeting,
  parseDateOnly,
  toDateOnly,
  tripDateWindow,
  tripDurationDays,
} from './dates'

describe('tripDateWindow', () => {
  it('vai de 1 ano antes do início a 1 ano depois do fim', () => {
    expect(tripDateWindow('2027-05-03', '2027-05-10')).toEqual({
      min: '2026-05-03',
      max: '2028-05-10',
    })
  })

  it('29/02 vira 28/02 em ano não bissexto, como o Postgres', () => {
    expect(tripDateWindow('2028-02-29', '2028-02-29')).toEqual({
      min: '2027-02-28',
      max: '2029-02-28',
    })
  })

  it('data inválida devolve null', () => {
    expect(tripDateWindow('x', '2027-05-10')).toBeNull()
    expect(tripDateWindow('2027-05-03', '2027-02-31')).toBeNull()
  })
})

describe('parseDateOnly', () => {
  it('converte YYYY-MM-DD em meia-noite local, sem deslocar o dia', () => {
    const date = parseDateOnly('2027-05-03')
    expect(date).not.toBeNull()
    expect(date?.getFullYear()).toBe(2027)
    expect(date?.getMonth()).toBe(4)
    expect(date?.getDate()).toBe(3)
    expect(date?.getHours()).toBe(0)
  })

  it('aceita 29 de fevereiro em ano bissexto', () => {
    expect(parseDateOnly('2028-02-29')).not.toBeNull()
  })

  it.each(['2027-02-31', '2027-02-29', '2027-13-01', '2027-00-10', '2027-04-31'])(
    'rejeita a data impossível %s',
    (value) => {
      expect(parseDateOnly(value)).toBeNull()
    },
  )

  it.each(['', '03/05/2027', '2027-5-3', '2027-05-03T00:00:00Z', ' 2027-05-03'])(
    'rejeita o formato inválido %j',
    (value) => {
      expect(parseDateOnly(value)).toBeNull()
    },
  )

  it('faz ida e volta com toDateOnly', () => {
    const date = parseDateOnly('2026-12-31')
    expect(date && toDateOnly(date)).toBe('2026-12-31')
  })
})

describe('tripDurationDays', () => {
  it('conta o dia de início e o de fim', () => {
    expect(tripDurationDays('2027-05-03', '2027-05-10')).toBe(8)
  })

  it('vale 1 para viagem de um dia', () => {
    expect(tripDurationDays('2027-05-03', '2027-05-03')).toBe(1)
  })

  it('atravessa virada de ano', () => {
    expect(tripDurationDays('2026-12-28', '2027-01-03')).toBe(7)
  })

  it('não é afetado por horário de verão', () => {
    // Fim do horário de verão nos EUA/Europa em março: diferença de 23h não pode virar 0 dia.
    expect(tripDurationDays('2027-03-10', '2027-03-20')).toBe(11)
  })

  it('retorna null quando o fim é anterior ao início', () => {
    expect(tripDurationDays('2027-05-10', '2027-05-03')).toBeNull()
  })

  it('retorna null com data inválida', () => {
    expect(tripDurationDays('2027-02-31', '2027-03-05')).toBeNull()
  })
})

describe('formatDateRange', () => {
  it('formata o período em pt-BR', () => {
    // O Intl usa espaços finos (U+2009) ao redor do travessão; normalizamos para comparar.
    const formatted = formatDateRange('2027-05-03', '2027-05-10').replace(/\s/g, ' ')
    expect(formatted).toBe('3 – 10 de mai. de 2027')
  })

  it('retorna vazio para período invertido ou inválido', () => {
    expect(formatDateRange('2027-05-10', '2027-05-03')).toBe('')
    expect(formatDateRange('x', '2027-05-03')).toBe('')
  })
})

describe('formatDuration', () => {
  it('usa singular e plural', () => {
    expect(formatDuration(1)).toBe('1 dia')
    expect(formatDuration(8)).toBe('8 dias')
  })
})

describe('getGreeting', () => {
  const at = (hour: number, minute = 0) => new Date(2027, 4, 3, hour, minute)

  it.each([
    [0, 'Boa noite'],
    [4, 'Boa noite'],
    [5, 'Bom dia'],
    [11, 'Bom dia'],
    [12, 'Boa tarde'],
    [17, 'Boa tarde'],
    [18, 'Boa noite'],
    [23, 'Boa noite'],
  ])('às %ih diz "%s"', (hour, expected) => {
    expect(getGreeting(at(hour))).toBe(expected)
  })

  it('muda de faixa exatamente na hora cheia', () => {
    expect(getGreeting(at(11, 59))).toBe('Bom dia')
    expect(getGreeting(at(17, 59))).toBe('Boa tarde')
  })
})

describe('formatInstant', () => {
  const NOW = new Date(2026, 10, 24)

  it('no ano atual: dia, mês e hora, sem ano', () => {
    const text = formatInstant('2026-12-01T14:30:00', NOW)
    expect(text).toMatch(/1.*dez.*14:30/)
    expect(text).not.toContain('2026')
  })

  it('em outro ano: inclui o ano', () => {
    expect(formatInstant('2027-01-05T14:30:00', NOW)).toContain('2027')
  })

  it('instante inválido vira texto vazio', () => {
    expect(formatInstant('não é data', NOW)).toBe('')
  })
})

describe('daysBetween', () => {
  it('conta dias de hoje até a data alvo (futuro, hoje e passado)', () => {
    expect(daysBetween('2026-11-26', '2026-12-01')).toBe(5)
    expect(daysBetween('2026-11-26', '2026-11-26')).toBe(0)
    expect(daysBetween('2026-11-26', '2026-11-20')).toBe(-6)
  })

  it('não se perde na virada do horário de verão', () => {
    expect(daysBetween('2026-10-01', '2026-11-01')).toBe(31)
  })

  it('devolve null para datas inválidas', () => {
    expect(daysBetween('2026-02-31', '2026-03-01')).toBeNull()
    expect(daysBetween('2026-03-01', 'x')).toBeNull()
  })
})
