import type { MoveDirection } from '@/features/itinerary/data/itinerary-days'

/** Id do botão de mover; a lista usa o mesmo formato para devolver o foco depois da recarga. */
export function moveButtonId(itemId: string, direction: MoveDirection): string {
  return `roteiro-mover-${direction === 'up' ? 'cima' : 'baixo'}-${itemId}`
}
