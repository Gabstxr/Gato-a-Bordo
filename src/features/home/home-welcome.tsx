import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'

import { Illustration } from '@/components/illustration'
import { SectionHeading } from '@/components/section-heading'
import { Stamp } from '@/components/stamp'
import { Button } from '@/components/ui/button'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { EXAMPLE_TRIP_ID } from '@/features/trips/example-trip'
import { ExamplePreviewCard } from '@/features/trips/example-preview-card'
import { NotebookIndex } from '@/features/trips/notebook-index'

type HomeWelcomeProps = {
  /** Sem backend: troca os botões de acesso por um aviso honesto. */
  backendConfigured: boolean
}

/** Início para visitantes: apresentação editorial, acesso e pré-visualização. */
export function HomeWelcome({ backendConfigured }: HomeWelcomeProps) {
  return (
    <>
      <section aria-labelledby="home-title" className="pt-8 sm:pt-12 lg:pt-16">
        <p className="eyebrow">Caderno de viagens em grupo</p>
        <h1
          id="home-title"
          className="mt-3 text-[2.75rem] leading-[1] sm:text-[4.25rem] lg:text-[5rem]"
        >
          Toda viagem começa numa página em branco.
        </h1>
        <p className="mt-5 max-w-xl font-serif text-xl leading-snug text-muted-foreground italic sm:text-2xl">
          Planeje com quem vai junto, divida as contas e guarde as memórias num só caderno.
        </p>

        {backendConfigured ? (
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link to="/criar-conta">
                Criar conta
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/entrar">Entrar</Link>
            </Button>
          </div>
        ) : (
          <BackendNotConfigured variant="compact" className="mt-8" />
        )}

        <figure className="mt-10">
          <div
            aria-hidden="true"
            className="relative grid min-h-64 place-items-center overflow-hidden rounded-2xl border border-border bg-primary-soft px-6 py-10 sm:min-h-80"
          >
            <span className="absolute inset-x-6 top-5 border-t-2 border-dashed border-primary/60" />
            <span className="absolute inset-x-6 bottom-5 border-t-2 border-dashed border-primary/60" />
            <Illustration name="gato-chapeu-mala" className="w-44 sm:w-56" />
            <Stamp className="absolute right-5 bottom-8 sm:right-10 sm:size-24">
              Próxima parada
            </Stamp>
          </div>
          <figcaption className="mt-3 flex items-baseline gap-3 text-xs text-muted-foreground">
            <span aria-hidden="true" className="h-px w-8 translate-y-[-0.2rem] bg-foreground/30" />
            As capas das suas viagens aparecem aqui, em tamanho grande.
          </figcaption>
        </figure>
      </section>

      <section aria-labelledby="notebooks-title" className="mt-16 sm:mt-20">
        <SectionHeading
          id="notebooks-title"
          number="01"
          eyebrow="Índice"
          title="Quatro cadernos por viagem"
          description="Toque em um caderno para vê-lo na pré-visualização de exemplo."
        />
        <div className="mt-6">
          <NotebookIndex />
        </div>
      </section>

      <section aria-labelledby="preview-title" className="mt-16 sm:mt-20">
        <SectionHeading
          id="preview-title"
          number="02"
          eyebrow="Pré-visualização"
          title="Antes da primeira viagem"
        />
        <div className="mt-6">
          <ExamplePreviewCard />
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          Ou vá direto ao{' '}
          <Link
            to={`/viagens/${EXAMPLE_TRIP_ID}/financeiro`}
            className="inline-flex min-h-11 items-center font-medium text-primary-ink underline-offset-4 hover:underline"
          >
            caderno Financeiro de exemplo
          </Link>
          .
        </p>
      </section>
    </>
  )
}
