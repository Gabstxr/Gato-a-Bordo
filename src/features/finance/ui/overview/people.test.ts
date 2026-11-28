import { describe, expect, it } from 'vitest'

import { paymentText, type PaymentParty } from './people'

const me: PaymentParty = { name: 'Você', me: true, many: false }
const ana: PaymentParty = { name: 'Ana', me: false, many: false }
const beto: PaymentParty = { name: 'Beto', me: false, many: false }
const casal: PaymentParty = { name: 'Ana e Beto', me: false, many: true }

describe('paymentText: dívida em aberto (owe)', () => {
  it('quem deve é sempre o sujeito; "você" no fim fica minúsculo', () => {
    expect(paymentText(me, ana, 'R$ 50,00', 'owe')).toBe('Você deve R$ 50,00 para Ana')
    expect(paymentText(ana, me, 'R$ 50,00', 'owe')).toBe('Ana deve R$ 50,00 para você')
    expect(paymentText(ana, beto, 'R$ 50,00', 'owe')).toBe('Ana deve R$ 50,00 para Beto')
  })

  it('casal sem nome usa o verbo no plural', () => {
    expect(paymentText(casal, me, 'R$ 9,00', 'owe')).toBe('Ana e Beto devem R$ 9,00 para você')
  })
})

describe('paymentText: pagamento feito (done)', () => {
  it('você pagou ou você recebeu; nunca "a Você"', () => {
    expect(paymentText(me, ana, 'R$ 50,00', 'done')).toBe('Você pagou R$ 50,00 para Ana')
    expect(paymentText(ana, me, 'R$ 50,00', 'done')).toBe('Você recebeu R$ 50,00 de Ana')
    expect(paymentText(ana, beto, 'R$ 50,00', 'done')).toBe('Ana pagou R$ 50,00 para Beto')
  })

  it('casal sem nome usa o verbo no plural', () => {
    expect(paymentText(casal, ana, 'R$ 9,00', 'done')).toBe('Ana e Beto pagaram R$ 9,00 para Ana')
    expect(paymentText(ana, { ...casal, me: true }, 'R$ 9,00', 'done')).toBe(
      'Ana e Beto receberam R$ 9,00 de Ana',
    )
  })
})
