import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'

import { Illustration } from '@/components/illustration'
import { PageContainer } from '@/components/layout/page-container'
import { Button } from '@/components/ui/button'
import { useDocumentTitle } from '@/hooks/use-document-title'

export function NotFoundPage() {
  useDocumentTitle('Página não encontrada')

  return (
    <PageContainer className="pt-12 pb-16 sm:pt-20 lg:pt-28">
      <p className="eyebrow">Erro 404</p>
      <p
        aria-hidden="true"
        className="mt-4 font-serif text-[7rem] leading-none font-normal text-primary-ink/15 sm:text-[10rem]"
      >
        404
      </p>
      <h1 className="-mt-6 text-[2.5rem] leading-[1.05] font-normal sm:-mt-10 sm:text-[3.25rem]">
        Esta página saiu do mapa.
      </h1>
      <p className="mt-5 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        O endereço pode ter mudado ou nunca ter existido. Que tal voltar ao começo do caderno?
      </p>
      <Illustration name="gato-placas" className="mt-8 w-40 sm:w-48" />
      <Button asChild className="mt-8 w-fit">
        <Link to="/">
          <ArrowLeft aria-hidden="true" />
          Voltar ao início
        </Link>
      </Button>
    </PageContainer>
  )
}
