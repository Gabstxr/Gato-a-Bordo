import { createBrowserRouter, type RouteObject } from 'react-router'

import { RequireAuth } from '@/features/auth/require-auth'
import { IMPLEMENTED_NOTEBOOKS, TRIP_NOTEBOOKS } from '@/features/trips/trip-modules'
import { TripRouteGuard } from '@/features/trips/trip-route-guard'
import { AccountPage } from '@/pages/account-page'
import { HomePage } from '@/pages/home-page'
import { InvitePage } from '@/pages/invite-page'
import { NewTripPage } from '@/pages/new-trip-page'
import { NotFoundPage } from '@/pages/not-found-page'
import { RouteErrorPage } from '@/pages/route-error-page'
import { SignInPage } from '@/pages/sign-in-page'
import { SignUpPage } from '@/pages/sign-up-page'
import { TripEditExpensePage } from '@/pages/trip-edit-expense-page'
import { TripEditItineraryItemPage } from '@/pages/trip-edit-itinerary-item-page'
import { TripEditJournalEntryPage } from '@/pages/trip-edit-journal-entry-page'
import { TripEditPlacePage } from '@/pages/trip-edit-place-page'
import { TripJournalPage } from '@/pages/trip-journal-page'
import { TripNewJournalEntryPage } from '@/pages/trip-new-journal-entry-page'
import { TripItineraryPage } from '@/pages/trip-itinerary-page'
import { TripNewItineraryItemPage } from '@/pages/trip-new-itinerary-item-page'
import { TripFinancePage } from '@/pages/trip-finance-page'
import { TripLayout } from '@/pages/trip-layout'
import { TripNewExpensePage } from '@/pages/trip-new-expense-page'
import { TripNewPlacePage } from '@/pages/trip-new-place-page'
import { TripModulePlaceholder } from '@/pages/trip-module-placeholder'
import { TripOverviewPage } from '@/pages/trip-overview-page'
import { TripPeoplePage } from '@/pages/trip-people-page'
import { TripPlacesPage } from '@/pages/trip-places-page'
import { TripsPage } from '@/pages/trips-page'

import { AppShell } from './app-shell'

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'entrar', element: <SignInPage /> },
      { path: 'criar-conta', element: <SignUpPage /> },
      // Trata a sessão por conta própria: o token do convite nunca vai para a URL de /entrar.
      { path: 'convite', element: <InvitePage /> },
      {
        // Exigem sessão; sem ela, /entrar?para=<caminho>.
        element: <RequireAuth />,
        children: [
          { path: 'viagens', element: <TripsPage /> },
          { path: 'viagens/nova', element: <NewTripPage /> },
          { path: 'conta', element: <AccountPage /> },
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
              { index: true, element: <TripOverviewPage /> },
              { path: 'financeiro', element: <TripFinancePage /> },
              { path: 'financeiro/nova', element: <TripNewExpensePage /> },
              { path: 'financeiro/despesas/:expenseId', element: <TripEditExpensePage /> },
              { path: 'roteiro', element: <TripItineraryPage /> },
              { path: 'roteiro/novo', element: <TripNewItineraryItemPage /> },
              { path: 'roteiro/:itemId', element: <TripEditItineraryItemPage /> },
              { path: 'lugares', element: <TripPlacesPage /> },
              { path: 'lugares/novo', element: <TripNewPlacePage /> },
              { path: 'lugares/:placeId', element: <TripEditPlacePage /> },
              { path: 'diario', element: <TripJournalPage /> },
              { path: 'diario/nova', element: <TripNewJournalEntryPage /> },
              { path: 'diario/:entryId', element: <TripEditJournalEntryPage /> },
              // Cadernos ainda não implementados.
              ...TRIP_NOTEBOOKS.filter((module) => !IMPLEMENTED_NOTEBOOKS.has(module.slug)).map(
                (module) => ({
                  path: module.path,
                  element: <TripModulePlaceholder slug={module.slug} />,
                }),
              ),
              { path: 'pessoas', element: <TripPeoplePage /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
