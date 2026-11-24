import type { Trip } from './types'

export const EXAMPLE_TRIP_ID = 'exemplo'

/**
 * Viagem usada SOMENTE na pré-visualização de layout (`/viagens/exemplo`).
 * Valores genéricos, sem dados financeiros. Sempre exibida com o aviso de pré-visualização.
 */
export const EXAMPLE_TRIP: Trip = {
  id: EXAMPLE_TRIP_ID,
  title: 'Viagem de exemplo',
  destination: 'Destino de exemplo',
  startDate: '2027-05-03',
  endDate: '2027-05-10',
  currency: 'BRL',
  budgetCents: null,
}
