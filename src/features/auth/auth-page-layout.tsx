import type { ReactNode } from 'react'

import { Illustration } from '@/components/illustration'
import { PageContainer } from '@/components/layout/page-container'

type AuthPageLayoutProps = {
  eyebrow: string
  title: string
  description: ReactNode
  children: ReactNode
  /** Rodapé (ex.: link para a outra página de acesso). */
  footer?: ReactNode
}

/** Moldura editorial das páginas de acesso: título serifado, formulário e uma capa decorativa. */
export function AuthPageLayout({
  eyebrow,
  title,
  description,
  children,
  footer,
}: AuthPageLayoutProps) {
  return (
    <PageContainer className="pt-8 pb-16 sm:pt-12 lg:grid lg:grid-cols-[1fr_20rem] lg:gap-16 lg:pt-16 lg:pb-24">
      <div className="max-w-md">
        <div className="flex items-end justify-between gap-4 lg:block">
          <p className="eyebrow">{eyebrow}</p>
          <Illustration name="gato-praia-coco" className="w-24 sm:w-28 lg:hidden" />
        </div>
        <h1 className="mt-3 text-[2.5rem] leading-[1.05] sm:text-[3.25rem]">{title}</h1>
        <div className="mt-4 font-serif text-lg leading-snug text-muted-foreground italic">
          {description}
        </div>
        <div className="mt-8">{children}</div>
        {footer ? (
          <div className="mt-8 border-t border-border pt-6 text-sm text-muted-foreground">
            {footer}
          </div>
        ) : null}
      </div>
      <Illustration name="gato-praia-coco" className="hidden w-full max-w-72 self-start lg:block" />
    </PageContainer>
  )
}
