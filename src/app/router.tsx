import { createBrowserRouter } from 'react-router'

import { TRIP_NOTEBOOKS } from '@/features/trips/trip-modules'
import { AccountPage } from '@/pages/account-page'
import { HomePage } from '@/pages/home-page'
import { NotFoundPage } from '@/pages/not-found-page'
import { RouteErrorPage } from '@/pages/route-error-page'
import { TripLayout } from '@/pages/trip-layout'
import { TripModulePlaceholder } from '@/pages/trip-module-placeholder'
import { TripOverviewPage } from '@/pages/trip-overview-page'
import { TripsPage } from '@/pages/trips-page'

import { AppShell } from './app-shell'

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'viagens', element: <TripsPage /> },
      {
        path: 'viagens/:tripId',
        element: <TripLayout />,
        children: [
          { index: true, element: <TripOverviewPage /> },
          ...TRIP_NOTEBOOKS.map((module) => ({
            path: module.path,
            element: <TripModulePlaceholder slug={module.slug} />,
          })),
        ],
      },
      { path: 'conta', element: <AccountPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
