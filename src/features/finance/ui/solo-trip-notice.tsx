import { Link } from 'react-router'

type SoloTripNoticeProps = {
  tripId: string
}

/** Viagem de uma pessoa só: a despesa é toda dela; convida quem vai junto para poder dividir. */
export function SoloTripNotice({ tripId }: SoloTripNoticeProps) {
  return (
    <p className="rounded-md bg-primary-soft px-4 py-3 text-sm leading-relaxed text-primary-ink">
      Convide quem vai com você para dividir as despesas.{' '}
      <Link
        to={`/viagens/${tripId}/pessoas`}
        className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
      >
        Ir para Pessoas
      </Link>
    </p>
  )
}
