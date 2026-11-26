import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { IncompleteDataError, INCOMPLETE_DATA_MESSAGE } from '@/lib/incomplete-data'

import { ErrorState } from './error-state'

describe('ErrorState', () => {
  it('usa a mensagem padrão (conexão) para erros comuns', () => {
    render(<ErrorState error={new Error('rede')} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/Verifique sua conexão/)
  })

  it('leitura cortada (IncompleteDataError) mostra a mensagem própria, sem pedir conexão', () => {
    render(<ErrorState error={new IncompleteDataError('as despesas')} />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(INCOMPLETE_DATA_MESSAGE)
    expect(alert).not.toHaveTextContent(/Verifique sua conexão/)
  })

  it('a descrição explícita tem prioridade', () => {
    render(<ErrorState error={new IncompleteDataError('x')} description="Texto da tela" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Texto da tela')
  })
})
