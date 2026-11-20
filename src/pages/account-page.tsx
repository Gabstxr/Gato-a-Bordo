import { ArrowLeft, LockKeyhole } from 'lucide-react'
import { Link } from 'react-router'

import { EmptyState } from '@/components/empty-state'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { useDocumentTitle } from '@/hooks/use-document-title'

export function AccountPage() {
  useDocumentTitle('Conta')

  return (
    <PageContainer className="pb-16 lg:pb-24">
      <PageHeader
        eyebrow="Perfil"
        title="Conta"
        description="Seu nome, sua foto e as pessoas com quem você viaja."
      />
      <EmptyState
        icon={LockKeyhole}
        eyebrow="Indisponível nesta versão"
        title="Autenticação ainda não configurada"
        description={
          <>
            <p>
              O login e o perfil chegam quando o Tripbook for conectado ao servidor. Por enquanto
              não há conta para entrar.
            </p>
            <p className="mt-3">
              Nada do que você vê aqui é salvo e nenhum dado pessoal é coletado.
            </p>
          </>
        }
        action={
          <Button asChild variant="outline">
            <Link to="/">
              <ArrowLeft aria-hidden="true" />
              Voltar ao início
            </Link>
          </Button>
        }
      />
    </PageContainer>
  )
}
