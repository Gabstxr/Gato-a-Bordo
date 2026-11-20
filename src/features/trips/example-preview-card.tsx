import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'

import { CoverImage } from '@/components/cover-image'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

import { EXAMPLE_TRIP_ID } from './example-trip'

type ExamplePreviewCardProps = {
  headingLevel?: 'h2' | 'h3'
}

/** Acesso à pré-visualização de layout com uma viagem de exemplo. */
export function ExamplePreviewCard({ headingLevel = 'h3' }: ExamplePreviewCardProps) {
  const Heading = headingLevel

  return (
    <Card className="overflow-hidden sm:grid sm:grid-cols-[2fr_3fr]">
      <CoverImage
        alt=""
        ratio="16/9"
        tone="earth"
        placeholderLabel={null}
        className="sm:aspect-auto sm:h-full"
      />
      <div className="flex flex-col items-start p-6 sm:p-8">
        <Badge variant="earth">Pré-visualização</Badge>
        <Heading className="mt-4 text-2xl leading-tight font-normal sm:text-[1.75rem]">
          Veja como uma viagem vai ficar
        </Heading>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">
          Uma viagem de exemplo, com valores genéricos, para conhecer o layout da capa e dos
          cadernos. Nada ali é seu nem fica salvo.
        </p>
        <Button asChild variant="outline" className="mt-6">
          <Link to={`/viagens/${EXAMPLE_TRIP_ID}`}>
            Abrir pré-visualização
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </Card>
  )
}
