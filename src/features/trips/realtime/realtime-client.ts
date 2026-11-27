import type { TripbookClient } from '@/lib/supabase'

/** Tópico do canal privado de uma viagem (contrato com o backend). */
export function tripChannelTopic(tripId: string): string {
  return `trip:${tripId}`
}

export const CHANGE_EVENT = 'change'

/** Status do canal que importam para o app (os demais são ignorados). */
export type ChannelStatus = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED'

export interface RealtimeChannelLike {
  /** Escuta o broadcast `change` (o payload chega sem validação). */
  onChange: (callback: (payload: unknown) => void) => void
  subscribe: (callback: (status: string) => void) => void
  remove: () => Promise<unknown>
}

/** A parte do cliente Supabase que o app usa; existe para o fake dos testes ser tipado. */
export interface RealtimeClientLike {
  openChannel: (tripId: string) => RealtimeChannelLike
  /** Entrega ao Realtime o token atual do usuário. */
  authenticate: () => Promise<void>
  /** Avisa quando o token muda (login ou renovação). Devolve o cancelamento. */
  onTokenChange: (callback: () => void) => () => void
}

/** Adapta o cliente do Supabase: canal privado por viagem, sempre autenticado. */
export function toRealtimeClient(client: TripbookClient): RealtimeClientLike {
  return {
    openChannel(tripId) {
      const channel = client.channel(tripChannelTopic(tripId), { config: { private: true } })
      return {
        onChange(callback) {
          channel.on('broadcast', { event: CHANGE_EVENT }, (message) => {
            callback(message.payload)
          })
        },
        subscribe(callback) {
          channel.subscribe((status) => {
            callback(status)
          })
        },
        remove: () => client.removeChannel(channel),
      }
    },
    authenticate: () => client.realtime.setAuth(),
    onTokenChange(callback) {
      const { data } = client.auth.onAuthStateChange((event) => {
        if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') callback()
      })
      return () => {
        data.subscription.unsubscribe()
      }
    },
  }
}
