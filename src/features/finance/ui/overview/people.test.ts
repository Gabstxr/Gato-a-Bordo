import { describe, expect, it } from 'vitest'

import { paymentText, type PaymentParty } from './people'

const me: PaymentParty = { name: 'Você', me: true, many: false }
const ana: PaymentParty = { name: 'Ana', me: false, many: false }
const beto: PaymentParty = { name: 'Beto', me: false, many: false }
const casal: PaymentParty = { name: 'Ana e Beto', me: false, many: true }

describe('paymentText', () => {
  it('quem paga é você: "Você paga ... para Ana"', () => {
    expect(paymentText(me, ana, 'R$ 50,00', 'now')).toBe('Você paga R$ 50,00 para Ana')
    expect(paymentText(me, ana, 'R$ 50,00', 'done')).toBe('Você pagou R$ 50,00 para Ana')
  })

  it('quem recebe é você: vira o sujeito, sem "a Você"', () => {
    expect(paymentText(ana, me, 'R$ 50,00', 'now')).toBe('Você recebe R$ 50,00 de Ana')
    expect(paymentText(ana, me, 'R$ 50,00', 'done')).toBe('Você recebeu R$ 50,00 de Ana')
  })

  it('entre outras pessoas: "Ana paga ... para Beto"', () => {
    expect(paymentText(ana, beto, 'R$ 50,00', 'now')).toBe('Ana paga R$ 50,00 para Beto')
  })

  it('casal sem nome usa o verbo no plural', () => {
    expect(paymentText(casal, me, 'R$ 9,00', 'now')).toBe('Você recebe R$ 9,00 de Ana e Beto')
    expect(paymentText(casal, ana, 'R$ 9,00', 'now')).toBe('Ana e Beto pagam R$ 9,00 para Ana')
    expect(paymentText(ana, { ...casal, me: true }, 'R$ 9,00', 'done')).toBe(
      'Ana e Beto receberam R$ 9,00 de Ana',
    )
  })
})
