import { describe, expect, it } from 'vitest'

import { centsToInput, currencyFractionDigits, formatCents, parseMoneyToCents } from './money'

describe('parseMoneyToCents', () => {
  it.each([
    ['1.234,56', 123456],
    ['1234,56', 123456],
    ['0,01', 1],
    ['0,99', 99],
    ['  250,00  ', 25000],
  ])('converte %j em %d centavos', (input, expected) => {
    expect(parseMoneyToCents(input)).toBe(expected)
  })

  it('aceita separadores de milhar', () => {
    expect(parseMoneyToCents('1.234')).toBe(123400)
    expect(parseMoneyToCents('12.345.678,90')).toBe(1234567890)
  })

  it('aceita uma casa decimal', () => {
    expect(parseMoneyToCents('10,5')).toBe(1050)
    expect(parseMoneyToCents('1.000,1')).toBe(100010)
  })

  it('aceita valores sem casas decimais', () => {
    expect(parseMoneyToCents('0')).toBe(0)
    expect(parseMoneyToCents('15')).toBe(1500)
  })

  it('não usa ponto flutuante (sem erro de arredondamento)', () => {
    expect(parseMoneyToCents('0,29')).toBe(29)
    expect(parseMoneyToCents('1,15')).toBe(115)
  })

  it.each(['-1', '-1.234,56', '- 5'])('rejeita negativo %j', (input) => {
    expect(parseMoneyToCents(input)).toBeNull()
  })

  it.each(['abc', '12a', 'R$ 10', '1e5', '10,5x'])('rejeita letras %j', (input) => {
    expect(parseMoneyToCents(input)).toBeNull()
  })

  it.each(['1,234', '0,001', '1.234,567'])('rejeita mais de 2 casas decimais %j', (input) => {
    expect(parseMoneyToCents(input)).toBeNull()
  })

  it.each(['', '   '])('rejeita vazio %j', (input) => {
    expect(parseMoneyToCents(input)).toBeNull()
  })

  it.each(['1.23', '12.34', '1.2345', '1,', ',50', '1..000', '1.000.00'])(
    'rejeita formatos ambíguos ou malformados %j',
    (input) => {
      expect(parseMoneyToCents(input)).toBeNull()
    },
  )

  it('rejeita valores além do inteiro seguro', () => {
    expect(parseMoneyToCents('999999999999999999')).toBeNull()
  })
})

describe('formatCents', () => {
  it('formata em reais no padrão pt-BR', () => {
    expect(formatCents(123456, 'BRL')).toMatch(/^R\$\s1\.234,56$/)
  })

  it('formata outras moedas', () => {
    expect(formatCents(5000, 'USD')).toMatch(/^US\$\s50,00$/)
    expect(formatCents(99, 'EUR')).toMatch(/^€\s0,99$/)
  })

  it('formata zero', () => {
    expect(formatCents(0, 'BRL')).toMatch(/^R\$\s0,00$/)
  })

  it('não quebra com código de moeda desconhecido pelo Intl', () => {
    expect(formatCents(1050, 'ZZ')).toBe('ZZ 10,50')
  })

  it('moeda sem casas decimais (CLP): sem centavos na exibição', () => {
    expect(formatCents(150000, 'CLP')).toMatch(/^CLP\s1\.500$/)
  })

  it('CLP com centavos (dado inesperado): mostra os centavos em vez de arredondar', () => {
    expect(formatCents(150050, 'CLP')).toMatch(/^CLP\s1\.500,50$/)
  })
})

describe('currencyFractionDigits', () => {
  it('2 casas para BRL/USD/EUR, 0 para CLP', () => {
    expect(currencyFractionDigits('BRL')).toBe(2)
    expect(currencyFractionDigits('USD')).toBe(2)
    expect(currencyFractionDigits('EUR')).toBe(2)
    expect(currencyFractionDigits('CLP')).toBe(0)
  })

  it('moeda desconhecida pelo Intl conta como 2', () => {
    expect(currencyFractionDigits('ZZ')).toBe(2)
  })
})

describe('parseMoneyToCents: casos-limite', () => {
  it('rejeita vírgula sem casas e casas sem parte inteira', () => {
    expect(parseMoneyToCents('1,')).toBeNull()
    expect(parseMoneyToCents(',5')).toBeNull()
  })

  it('aceita exatamente Number.MAX_SAFE_INTEGER centavos', () => {
    // 9007199254740991 centavos = 90.071.992.547.409,91
    expect(parseMoneyToCents('90.071.992.547.409,91')).toBe(Number.MAX_SAFE_INTEGER)
    expect(parseMoneyToCents('90071992547409,91')).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('rejeita um centavo acima de Number.MAX_SAFE_INTEGER', () => {
    expect(parseMoneyToCents('90.071.992.547.409,92')).toBeNull()
    expect(parseMoneyToCents('90071992547409,92')).toBeNull()
  })
})

describe('centsToInput', () => {
  it('gera texto que parseMoneyToCents lê de volta (ida e volta)', () => {
    for (const cents of [0, 5, 99, 100, 123456, 1_000_000_000_000]) {
      expect(parseMoneyToCents(centsToInput(cents))).toBe(cents)
    }
    expect(centsToInput(123456)).toBe('1234,56')
    expect(centsToInput(5)).toBe('0,05')
  })
})
