import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { PageContainer } from '@/components/layout/page-container'
import { googleSignInEnabled } from '@/features/auth/google-enabled'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** E-mail público para pedidos sobre dados pessoais (acesso, correção, exclusão). */
export const PRIVACY_CONTACT_EMAIL = 'mateus1030@gmail.com'

const UPDATED_AT = '2026-12-01'
const UPDATED_AT_LABEL = '1º de dezembro de 2026'

const linkClass =
  'font-medium text-primary-ink underline underline-offset-4 decoration-primary-ink/40 hover:decoration-primary-ink'

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="text-2xl leading-snug font-normal sm:text-[1.75rem]">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-base leading-relaxed text-foreground [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </section>
  )
}

/** Política de privacidade (LGPD): o que o app guarda, com quem divide e como pedir a exclusão. */
export function PrivacyPage() {
  useDocumentTitle('Política de privacidade')
  const mailto = `mailto:${PRIVACY_CONTACT_EMAIL}`

  return (
    <PageContainer className="pt-8 pb-16 sm:pt-12 lg:pt-16">
      <article className="max-w-2xl">
        <p className="eyebrow">Privacidade</p>
        <h1 className="mt-3 text-[2.5rem] leading-[1.05] font-normal sm:text-[3.25rem]">
          Política de privacidade
        </h1>
        <p className="mt-4 font-mono text-xs text-muted-foreground">
          Atualizada em <time dateTime={UPDATED_AT}>{UPDATED_AT_LABEL}</time>
        </p>
        <p className="mt-6 text-lg leading-relaxed">
          O Gato a Bordo é um caderno de viagens em grupo. Esta página explica, em palavras simples,
          quais dados guardamos, para quê, com quem eles passam e como você pode pedir para ver,
          corrigir ou apagar o que é seu. Ela segue a Lei Geral de Proteção de Dados (LGPD, Lei nº
          13.709/2018).
        </p>

        <Section id="privacidade-responsavel" title="Quem cuida dos dados">
          <p>
            O responsável pelos dados é a equipe do Gato a Bordo. Para qualquer pedido ou dúvida
            sobre privacidade, escreva para{' '}
            <a href={mailto} className={linkClass}>
              {PRIVACY_CONTACT_EMAIL}
            </a>
            .
          </p>
        </Section>

        <Section id="privacidade-dados" title="O que guardamos">
          <ul>
            <li>
              <strong>Conta:</strong> seu nome e seu e-mail. A senha é guardada pelo serviço de
              login só em forma cifrada; ninguém da equipe consegue lê-la.
            </li>
            <li>
              <strong>Viagens:</strong> nome, destino, datas, orçamento, moeda e a foto de capa.
            </li>
            <li>
              <strong>Pessoas:</strong> quem participa de cada viagem, o papel de cada um e os
              casais ou famílias que vocês montarem.
            </li>
            <li>
              <strong>Financeiro:</strong> despesas, quem pagou, como cada uma foi dividida e os
              pagamentos entre vocês.
            </li>
            <li>
              <strong>Lugares, roteiro e diário:</strong> o que vocês escreverem, os endereços
              escolhidos e as fotos enviadas.
            </li>
          </ul>
          <p>
            Antes de enviar uma foto, o próprio navegador a regrava e apaga os dados escondidos
            dela, como a localização do GPS e o modelo da câmera.
          </p>
          <p>
            Não pedimos CPF, telefone, endereço de casa nem dados de cartão. O app não registra
            pagamentos de verdade: ele só anota quem deve quanto a quem.
          </p>
        </Section>

        <Section id="privacidade-uso" title="Para que usamos">
          <ul>
            <li>Para você entrar na sua conta e recuperar a senha.</li>
            <li>
              Para mostrar cada viagem só a quem participa dela e manter todos sincronizados em
              tempo real.
            </li>
            <li>Para calcular a divisão das despesas e os saldos do grupo.</li>
          </ul>
          <p>
            A base legal é a execução do serviço que você pediu ao criar a conta (art. 7º, V, da
            LGPD). Não usamos seus dados para publicidade, não vendemos dados e não criamos perfis
            de comportamento.
          </p>
        </Section>

        <Section id="privacidade-quem-ve" title="Quem vê o que você registra">
          <p>
            Tudo o que é registrado numa viagem (despesas, lugares, roteiro, diário e fotos) fica
            visível para todas as pessoas que participam dela. Quem não participa não vê nada. Só
            entra na viagem quem recebe um convite.
          </p>
        </Section>

        <Section id="privacidade-servicos" title="Serviços que usamos">
          <p>Para funcionar, o app conta com estes serviços de outras empresas:</p>
          <ul>
            <li>
              <strong>Supabase:</strong> guarda o banco de dados, as fotos e o login. Os servidores
              ficam nos Estados Unidos.
            </li>
            <li>
              <strong>Netlify:</strong> entrega as páginas do site.
            </li>
            {googleSignInEnabled() ? (
              <li>
                <strong>Google (login):</strong> se você escolher entrar com o Google, ele confirma
                quem você é e nos passa seu nome e seu e-mail. Não recebemos sua senha do Google.
              </li>
            ) : null}
            <li>
              <strong>Google Maps:</strong> quando você busca um lugar, o texto da busca vai para o
              Google, que devolve as sugestões e o mapa.
            </li>
            <li>
              <strong>Unsplash:</strong> quando você procura uma foto de capa, o termo da busca vai
              para o Unsplash, e as fotos escolhidas são exibidas a partir dos servidores dele.
            </li>
          </ul>
          <p>
            Esses serviços também recebem dados técnicos da conexão, como o endereço IP, e seguem as
            próprias políticas de privacidade. Como alguns ficam fora do Brasil, seus dados podem
            ser tratados em outros países, sempre para fazer o app funcionar (art. 33 da LGPD).
          </p>
        </Section>

        <Section id="privacidade-navegador" title="O que fica no seu navegador">
          <p>O app não usa cookies de propaganda nem de rastreamento. No seu navegador ficam:</p>
          <ul>
            <li>a sessão de login, para você não precisar entrar toda vez;</li>
            <li>a preferência de tema (claro ou escuro);</li>
            <li>um convite aberto antes do login, guardado por até 1 hora;</li>
            <li>quais dias do roteiro estão abertos, apagado quando a aba fecha.</li>
          </ul>
          <p>Ao sair da conta, a sessão é apagada.</p>
        </Section>

        <Section id="privacidade-direitos" title="Seus direitos">
          <p>
            Você pode pedir para confirmar quais dados temos sobre você, receber uma cópia, corrigir
            o que estiver errado e apagar a conta. Parte disso você faz no próprio app: trocar a
            senha e excluir a conta na página{' '}
            <Link to="/conta" className={linkClass}>
              Conta
            </Link>
            , e editar ou apagar o que registrou dentro de cada viagem. Para o resto (como mudar seu
            nome ou receber uma cópia dos dados), escreva para{' '}
            <a href={mailto} className={linkClass}>
              {PRIVACY_CONTACT_EMAIL}
            </a>
            . Respondemos em até 15 dias.
          </p>
        </Section>

        <Section id="privacidade-exclusao" title="Quando você exclui a conta">
          <p>
            Em Conta, &ldquo;Excluir minha conta&rdquo; apaga na hora seu login, seu e-mail e os
            convites que você criou. Então:
          </p>
          <ul>
            <li>Viagens que só você usava são apagadas com tudo dentro, inclusive fotos e capa.</li>
            <li>
              Viagens que você criou e que têm outras pessoas passam para o participante mais
              antigo.
            </li>
            <li>
              Nas viagens em grupo onde você tem despesas ou pagamentos, eles continuam lá para não
              mudar a conta dos outros, mas seu nome vira &ldquo;Conta excluída&rdquo;. Nas outras,
              você sai da viagem.
            </li>
            <li>
              O que você escreveu no diário e nos lugares de uma viagem em grupo continua lá, sem o
              seu nome, porque faz parte do caderno de todos. Se quiser apagar algo, apague no
              próprio app antes de excluir a conta.
            </li>
          </ul>
          <p>
            Quando uma viagem é excluída, as fotos e a capa dela também são apagadas dos nossos
            servidores.
          </p>
        </Section>

        <Section id="privacidade-seguranca" title="Segurança">
          <p>
            A conexão é sempre cifrada (HTTPS). No banco, cada viagem só pode ser lida por quem
            participa dela, e as fotos ficam em áreas privadas, abertas por links temporários.
            Nenhum sistema é infalível: se acontecer um incidente que possa afetar você, avisaremos
            você e a Autoridade Nacional de Proteção de Dados (ANPD), como pede a lei.
          </p>
        </Section>

        <Section id="privacidade-idade" title="Idade">
          <p>
            O app é feito para maiores de 18 anos. Menores só devem usá-lo com a autorização e o
            acompanhamento de um responsável.
          </p>
        </Section>

        <Section id="privacidade-mudancas" title="Mudanças nesta política">
          <p>Se esta política mudar, a data no topo da página muda junto.</p>
        </Section>
      </article>
    </PageContainer>
  )
}
