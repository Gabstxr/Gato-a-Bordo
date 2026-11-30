import { describe, expect, it } from 'vitest'

import { formatTime, minutesOf, parseTimeText, timeOptions } from './time-text'

describe('parseTimeText', () => {
  it.each([
    ['9', '09:00'],
    ['09', '09:00'],
    ['9h', '09:00'],
    ['9:30', '09:30'],
    ['9h30', '09:30'],
    ['9.30', '09:30'],
    ['930', '09:30'],
    ['0930', '09:30'],
    [' 21:05 ', '21:05'],
    ['0', '00:00'],
    ['9:', '09:00'],
    ['23:59', '23:59'],
  ])('"%s" vira %s', (text, expected) => {
    expect(parseTimeText(text)).toBe(expected)
  })

  it.each(['', 'abc', '24', '9:60', '2400', '12345', '9:3'])('"%s" não é horário', (text) => {
    expect(parseTimeText(text)).toBeNull()
  })
})

describe('timeOptions', () => {
  it('um dia inteiro de 15 em 15 minutos, a partir da meia-noite', () => {
    const options = timeOptions(15)
    expect(options).toHaveLength(96)
    expect(options.slice(0, 3)).toEqual(['00:00', '00:15', '00:30'])
    expect(options.at(-1)).toBe('23:45')
  })

  it('com "depois de", começa no próximo passo e dá a volta', () => {
    const options = timeOptions(15, '09:00')
    expect(options.slice(0, 2)).toEqual(['09:15', '09:30'])
    expect(options.at(-1)).toBe('09:00')
    expect(timeOptions(15, '09:10')[0]).toBe('09:15')
    expect(timeOptions(15, '23:50')[0]).toBe('00:00')
  })

  it('"depois de" inválido é ignorado', () => {
    expect(timeOptions(15, '9')[0]).toBe('00:00')
  })
})

describe('formatTime e minutesOf', () => {
  it('convertem nos dois sentidos, com volta no dia', () => {
    expect(formatTime(570)).toBe('09:30')
    expect(formatTime(24 * 60 + 15)).toBe('00:15')
    expect(minutesOf('09:30')).toBe(570)
    expect(minutesOf('9:30')).toBeNull()
  })
})
