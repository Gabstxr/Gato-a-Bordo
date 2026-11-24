type Listener = () => void

const listeners = new Set<Listener>()

/** Inscreve-se para recarregar quando viagens forem criadas ou alteradas. */
export function onTripsChanged(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Avisa os hooks de viagens (`useTrips`, `useTrip`) que os dados mudaram. */
export function notifyTripsChanged(): void {
  for (const listener of listeners) listener()
}
