import { Illustration } from '@/components/illustration'
import type { IllustrationName } from '@/components/illustrations/registry'

type TripTabHeaderProps = {
  /** id do título, para o `aria-labelledby` da seção. */
  id: string
  eyebrow: string
  title: string
  subtitle: string
  /** O gato da aba (único da tela: os estados vazios destas abas usam só o ícone). */
  illustration: IllustrationName
}

/**
 * Topo das abas da viagem (fora da Visão geral): rótulo, título, subtítulo e um gato pequeno à
 * direita, no lugar da foto de capa que fica só na Visão geral.
 */
export function TripTabHeader({ id, eyebrow, title, subtitle, illustration }: TripTabHeaderProps) {
  return (
    <div className="flex items-end justify-between gap-6">
      <div className="min-w-0">
        <p className="eyebrow">{eyebrow}</p>
        <h2 id={id} className="mt-3 text-[2.5rem] leading-tight sm:text-5xl">
          {title}
        </h2>
        <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
          {subtitle}
        </p>
      </div>
      <Illustration
        name={illustration}
        className="w-16 shrink-0 animate-float text-foreground/80 sm:w-24"
      />
    </div>
  )
}
