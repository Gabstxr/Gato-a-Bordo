import { createBrowserRouter, type RouteObject } from 'react-router'

import { PageLoading } from '@/components/layout/page-loading'
import { RequireAuth } from '@/features/auth/require-auth'
import { billingUrl } from '@/features/billing/billing-url'
import { IMPLEMENTED_NOTEBOOKS, TRIP_NOTEBOOKS } from '@/features/trips/trip-modules'
import { TripRouteGuard } from '@/features/trips/trip-route-guard'
import { HomePage } from '@/pages/home-page'
import { NotFoundPage } from '@/pages/not-found-page'
import { RouteErrorPage } from '@/pages/route-error-page'
import { TripLayout } from '@/pages/trip-layout'
import { TripModulePlaceholder } from '@/pages/trip-module-placeholder'

import { AppShell } from './app-shell'

/**
 * Início, 404, guardas e layout da viagem vão no JS principal; as demais páginas usam `lazy` e
 * viram chunks próprios, baixados ao abrir a rota. Na troca de página, a anterior fica na tela
 * até o chunk chegar (o AppShell marca o conteúdo como ocupado). Se o download falhar, o erro
 * cai no `errorElement` da raiz.
 */
export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    // Primeira carga direto numa rota lazy: aparece antes de o AppShell existir.
    HydrateFallback: PageLoading,
    children: [
      { index: true, element: <HomePage /> },
      {
        path: 'entrar',
        lazy: async () => ({ Component: (await import('@/pages/sign-in-page')).SignInPage }),
      },
      {
        path: 'criar-conta',
        lazy: async () => ({ Component: (await import('@/pages/sign-up-page')).SignUpPage }),
      },
      {
        path: 'esqueci-senha',
        lazy: async () => ({
          Component: (await import('@/pages/forgot-password-page')).ForgotPasswordPage,
        }),
      },
      // Destino do link do e-mail: a sessão chega pela URL, então fica fora do RequireAuth.
      {
        path: 'redefinir-senha',
        lazy: async () => ({
          Component: (await import('@/pages/reset-password-page')).ResetPasswordPage,
        }),
      },
      // Trata a sessão por conta própria: o token do convite nunca vai para a URL de /entrar.
      {
        path: 'convite',
        lazy: async () => ({ Component: (await import('@/pages/invite-page')).InvitePage }),
      },
      {
        path: 'privacidade',
        lazy: async () => ({ Component: (await import('@/pages/privacy-page')).PrivacyPage }),
      },
      {
        // Exigem sessão; sem ela, /entrar?para=<caminho>.
        element: <RequireAuth />,
        children: [
          {
            path: 'viagens',
            lazy: async () => ({ Component: (await import('@/pages/trips-page')).TripsPage }),
          },
          {
            path: 'viagens/nova',
            lazy: async () => ({ Component: (await import('@/pages/new-trip-page')).NewTripPage }),
          },
          {
            path: 'conta',
            lazy: async () => ({ Component: (await import('@/pages/account-page')).AccountPage }),
          },
          // Só existe com a cobrança ligada; sem ela, cai na página não encontrada.
          ...(billingUrl() === null
            ? []
            : [
                {
                  path: 'planos',
                  lazy: async () => ({
                    Component: (await import('@/pages/plans-page')).PlansPage,
                  }),
                },
              ]),
        ],
      },
      {
        // /viagens/exemplo é pública; as demais viagens exigem sessão.
        path: 'viagens/:tripId',
        element: <TripRouteGuard />,
        children: [
          {
            element: <TripLayout />,
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('@/pages/trip-overview-page')).TripOverviewPage,
                }),
              },
              {
                path: 'editar',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-edit-page')).TripEditPage,
                }),
              },
              {
                path: 'financeiro',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-finance-page')).TripFinancePage,
                }),
              },
              {
                path: 'financeiro/nova',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-new-expense-page')).TripNewExpensePage,
                }),
              },
              {
                path: 'financeiro/despesas/:expenseId',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-edit-expense-page')).TripEditExpensePage,
                }),
              },
              {
                path: 'roteiro',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-itinerary-page')).TripItineraryPage,
                }),
              },
              {
                path: 'roteiro/novo',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-new-itinerary-item-page'))
                    .TripNewItineraryItemPage,
                }),
              },
              {
                path: 'roteiro/:itemId',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-edit-itinerary-item-page'))
                    .TripEditItineraryItemPage,
                }),
              },
              {
                path: 'lugares',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-places-page')).TripPlacesPage,
                }),
              },
              {
                path: 'lugares/novo',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-new-place-page')).TripNewPlacePage,
                }),
              },
              {
                path: 'lugares/:placeId',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-edit-place-page')).TripEditPlacePage,
                }),
              },
              {
                path: 'diario',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-journal-page')).TripJournalPage,
                }),
              },
              {
                path: 'diario/nova',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-new-journal-entry-page'))
                    .TripNewJournalEntryPage,
                }),
              },
              {
                path: 'diario/:entryId',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-journal-entry-page')).TripJournalEntryPage,
                }),
              },
              {
                path: 'diario/:entryId/editar',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-edit-journal-entry-page'))
                    .TripEditJournalEntryPage,
                }),
              },
              // Cadernos ainda não implementados.
              ...TRIP_NOTEBOOKS.filter((module) => !IMPLEMENTED_NOTEBOOKS.has(module.slug)).map(
                (module) => ({
                  path: module.path,
                  element: <TripModulePlaceholder slug={module.slug} />,
                }),
              ),
              {
                path: 'pessoas',
                lazy: async () => ({
                  Component: (await import('@/pages/trip-people-page')).TripPeoplePage,
                }),
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
