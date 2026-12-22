import { StaffRole } from '@restaurant-saas/shared';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminDashboardPage } from './admin/AdminDashboardPage';
import { AdminMenuPage } from './admin/AdminMenuPage';
import { AdminOrdersPage } from './admin/AdminOrdersPage';
import { AdminPaymentsPage } from './admin/AdminPaymentsPage';
import { AdminSettingsPage } from './admin/AdminSettingsPage';
import { AdminStaffPage } from './admin/AdminStaffPage';
import { AdminTablesPage } from './admin/AdminTablesPage';
import { AdminWaiterRequestsPage } from './admin/AdminWaiterRequestsPage';
import { NotificationSoundProvider } from './contexts/NotificationSoundContext';
import { CustomerMenuPage } from './customer/CustomerMenuPage';
import { CustomerOrderPage } from './customer/CustomerOrderPage';
import { KitchenOrdersPage } from './kitchen/KitchenOrdersPage';
import { AdminLayout } from './layouts/AdminLayout';
import { CustomerLayout } from './layouts/CustomerLayout';
import { KitchenLayout } from './layouts/KitchenLayout';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { StaffLoginPage } from './pages/StaffLoginPage';
import { ProtectedRoute, StaffGuestRoute } from './routes/ProtectedRoute';

const ADMIN_AND_WAITER = [StaffRole.OWNER, StaffRole.ADMIN, StaffRole.WAITER] as const;
const ADMIN_ONLY = [StaffRole.OWNER, StaffRole.ADMIN] as const;
const KITCHEN_ALLOWED = [StaffRole.OWNER, StaffRole.ADMIN, StaffRole.KITCHEN] as const;

export function AppRoutes() {
  return (
    <NotificationSoundProvider>
      <Routes>
        <Route path="/" element={<HomePage />} />

        {/* Customer QR Ordering Routes */}
        <Route element={<CustomerLayout />}>
          <Route path="/menu/:qrToken" element={<CustomerMenuPage />} />
          <Route path="/menu/:restaurantSlug/:qrToken" element={<CustomerMenuPage />} />
          <Route path="/order/:orderId" element={<CustomerOrderPage />} />
        </Route>

        {/* Kitchen Display System Routes */}
        <Route
          path="/kitchen/login"
          element={
            <StaffGuestRoute redirectTo="/kitchen/orders">
              <StaffLoginPage portal="kitchen" />
            </StaffGuestRoute>
          }
        />
        <Route path="/kitchen" element={<Navigate to="/kitchen/orders" replace />} />
        <Route
          element={
            <ProtectedRoute allowedRoles={KITCHEN_ALLOWED} loginPath="/kitchen/login">
              <KitchenLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/kitchen/orders" element={<KitchenOrdersPage />} />
        </Route>

        {/* Admin Dashboard Routes */}
        <Route
          path="/admin/login"
          element={
            <StaffGuestRoute redirectTo="/admin/dashboard">
              <StaffLoginPage portal="admin" />
            </StaffGuestRoute>
          }
        />
        <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
        <Route
          element={
            <ProtectedRoute allowedRoles={ADMIN_AND_WAITER} loginPath="/admin/login">
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
          <Route path="/admin/orders" element={<AdminOrdersPage />} />
          <Route path="/admin/waiter-requests" element={<AdminWaiterRequestsPage />} />
          <Route path="/admin/payments" element={<AdminPaymentsPage />} />
          <Route
            path="/admin/menu"
            element={
              <ProtectedRoute allowedRoles={ADMIN_ONLY} loginPath="/admin/login">
                <AdminMenuPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/tables"
            element={
              <ProtectedRoute allowedRoles={ADMIN_ONLY} loginPath="/admin/login">
                <AdminTablesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/staff"
            element={
              <ProtectedRoute allowedRoles={ADMIN_ONLY} loginPath="/admin/login">
                <AdminStaffPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <ProtectedRoute allowedRoles={ADMIN_ONLY} loginPath="/admin/login">
                <AdminSettingsPage />
              </ProtectedRoute>
            }
          />
        </Route>

        <Route
          path="*"
          element={
            <div className="flex min-h-screen items-center justify-center bg-cream p-6">
              <NotFoundPage />
            </div>
          }
        />
      </Routes>
    </NotificationSoundProvider>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
