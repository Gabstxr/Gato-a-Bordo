import { describe, expect, it, vi } from 'vitest'

import { scrollToFirstError } from './scroll-to-error'

function formWith(html: string): HTMLFormElement {
  const form = document.createElement('form')
  form.innerHTML = html
  document.body.append(form)
  return form
}

function submitEvent(form: HTMLFormElement) {
  return { target: form }
}

describe('scrollToFirstError', () => {
  it('vai ao primeiro campo com erro na ordem do formulário, centralizando', () => {
    const form = formWith('<input name="title"><input name="day"><input name="notes">')
    const scroll = vi.fn()
    const day = form.querySelector<HTMLInputElement>('[name="day"]')
    if (!day) throw new Error('sem campo day')
    day.scrollIntoView = scroll
    scrollToFirstError({ notes: { type: 'x' }, day: { type: 'x' } }, submitEvent(form))
    expect(day).toHaveFocus()
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }))
    form.remove()
  })

  it('campo aninhado (shares.0.amount) conta para o erro de shares', () => {
    const form = formWith('<input name="title"><input name="shares.0.amount">')
    scrollToFirstError({ shares: { type: 'x' } }, submitEvent(form))
    expect(form.elements.namedItem('shares.0.amount')).toHaveFocus()
    form.remove()
  })

  it('sem campo com esse nome, usa o primeiro aria-invalid depois de renderizar', async () => {
    const form = formWith(
      '<input name="title"><button type="button" aria-invalid="true">Datas</button>',
    )
    scrollToFirstError({ dates: { type: 'x' } }, submitEvent(form))
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(form.querySelector('button')).toHaveFocus()
    form.remove()
  })

  it('sem formulário no evento, não faz nada', () => {
    expect(() => {
      scrollToFirstError({ title: { type: 'x' } })
    }).not.toThrow()
  })
})
