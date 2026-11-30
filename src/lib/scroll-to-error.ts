import type { FieldErrors, FieldValues } from 'react-hook-form'

/**
 * Leva a tela até o primeiro campo com erro (na ordem do formulário, não na do objeto de erros),
 * centralizado para não ficar sob a barra fixa do topo, e põe o foco nele. Use como `onInvalid`
 * do `handleSubmit` (o formulário vem do evento de envio), com `shouldFocusError: false` no `useForm`: o foco do React Hook Form
 * rola na hora e cortaria a rolagem suave.
 *
 * Procura pelo `name` (campos aninhados como `shares.0.amount` contam para `shares`). Campo sem
 * `name` (ex.: um botão que abre um seletor) é achado depois da renderização, pelo
 * `aria-invalid` que o `FormField` coloca.
 */
export function scrollToFirstError<T extends FieldValues>(
  errors: FieldErrors<T>,
  /** O evento de envio que o `handleSubmit` repassa; o formulário é o `target`. */
  event?: { target: EventTarget | null },
): void {
  const form = event?.target
  if (!(form instanceof HTMLFormElement)) return
  const keys = Object.keys(errors)
  const byName = Array.from(form.elements).find((element): element is HTMLElement => {
    const name = element.getAttribute('name')
    return (
      element instanceof HTMLElement &&
      name !== null &&
      keys.some((key) => name === key || name.startsWith(`${key}.`))
    )
  })
  if (byName) {
    reveal(byName)
    return
  }
  requestAnimationFrame(() => {
    const invalid = form.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (invalid) reveal(invalid)
  })
}

function reveal(element: HTMLElement) {
  element.focus({ preventScroll: true })
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  // jsdom não tem scrollIntoView.
  element.scrollIntoView?.({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' })
}
