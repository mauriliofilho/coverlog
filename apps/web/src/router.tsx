import { createBrowserRouter } from 'react-router'
import { Layout } from './layout/Layout.tsx'
import { AiReviewPage } from './pages/AiReview.tsx'
import { DashboardPage } from './pages/Dashboard.tsx'
import { DocumentsPage } from './pages/Documents.tsx'
import { LoginPage } from './pages/Login.tsx'
import { OrderDetailPage } from './pages/OrderDetail.tsx'
import { OrdersPage } from './pages/Orders.tsx'
import { SettingsPage } from './pages/Settings.tsx'
import { TemplatesPage } from './pages/Templates.tsx'
import { VehicleDetailPage } from './pages/VehicleDetail.tsx'
import { VehiclesPage } from './pages/Vehicles.tsx'
import { RequireAuth } from './state.tsx'

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Layout />,
        children: [
          { index: true, element: <DashboardPage /> },
          {
            path: 'vehicles',
            children: [
              { index: true, element: <VehiclesPage /> },
              { path: ':id', element: <VehicleDetailPage /> },
            ],
          },
          {
            path: 'orders',
            children: [
              { index: true, element: <OrdersPage /> },
              { path: ':id', element: <OrderDetailPage /> },
            ],
          },
          { path: 'documents', element: <DocumentsPage /> },
          { path: 'templates', element: <TemplatesPage /> },
          { path: 'ai', element: <AiReviewPage /> },
          { path: 'settings', element: <SettingsPage /> },
        ],
      },
    ],
  },
])
