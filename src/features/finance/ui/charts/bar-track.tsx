const FILL = {
  primary: 'fill-primary-ink',
  lagoon: 'fill-lagoon-ink',
} as const

export type BarTone = keyof typeof FILL

type BarTrackProps = {
  /** 0..1; valores positivos pequenos continuam visíveis. */
  ratio: number
  tone: BarTone
}

/** Barra horizontal decorativa em SVG; o valor sempre aparece escrito ao lado. */
export function BarTrack({ ratio, tone }: BarTrackProps) {
  const clamped = Math.min(1, Math.max(0, ratio))
  const visible = clamped > 0 ? Math.max(clamped, 0.01) : 0
  return (
    <svg aria-hidden="true" focusable="false" className="block h-2 w-full">
      <rect width="100%" height="100%" rx="4" className="fill-muted" />
      <rect
        width={`${String(visible * 100)}%`}
        height="100%"
        rx="4"
        className={`origin-left animate-grow-x [transform-box:fill-box] ${FILL[tone]}`}
      />
    </svg>
  )
}
