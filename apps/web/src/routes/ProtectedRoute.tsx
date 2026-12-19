import { STAFF_ROLE_LABELS, StaffRole } from '@restaurant-saas/shared';
import { ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { LoadingState } from '../components/ui/StateViews';
import { useAuth } from '../contexts/contextStore';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: readonly StaffRole[];
  loginPath: '/admin/login' | '/kitchen/login';
}

export function ProtectedRoute({ children, allowedRoles, loginPath }: ProtectedRouteProps) {
  const { isAuthenticated, isInitializing, staff, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (isInitializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream p-6">
        <div className="w-full max-w-sm">
          <LoadingState message="Verifying staff session..." />
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !staff) {
    return <Navigate to={loginPath} replace state={{ from: location }} />;
  }

  if (allowedRoles && !allowedRoles.includes(staff.role)) {
    const allowedLabels = allowedRoles.map((role) => STAFF_ROLE_LABELS[role]).join(', ');

    return (
      <div className="flex min-h-screen items-center justify-center bg-cream p-6 text-charcoal">
        <div className="w-full max-w-md rounded-2xl border border-warm-border bg-card p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-crimson-soft text-crimson">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-semibold text-charcoal">Access Restricted</h1>
          <p className="mt-2 text-sm text-muted-ink">
            Signed in as <span className="font-medium text-charcoal">{staff.name}</span> (
            {STAFF_ROLE_LABELS[staff.role]}). This route requires one of: {allowedLabels}.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {staff.role === StaffRole.KITCHEN ? (
              <Button variant="outline" onClick={() => navigate('/kitchen/orders')}>
                Go to Kitchen Display
              </Button>
            ) : (
              <Button variant="outline" onClick={() => navigate('/admin/dashboard')}>
                Go to Admin Dashboard
              </Button>
            )}
            <Button variant="primary" onClick={logout}>
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

interface StaffGuestRouteProps {
  children: ReactNode;
  redirectTo: '/admin/dashboard' | '/kitchen/orders';
}

export function StaffGuestRoute({ children, redirectTo }: StaffGuestRouteProps) {
  const { isAuthenticated, isInitializing, staff } = useAuth();

  if (isInitializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream p-6">
        <div className="w-full max-w-sm">
          <LoadingState message="Checking existing session..." />
        </div>
      </div>
    );
  }

  if (isAuthenticated && staff) {
    if (staff.role === StaffRole.KITCHEN) {
      return <Navigate to="/kitchen/orders" replace />;
    }
    return <Navigate to={redirectTo} replace />;
  }

  return <>{children}</>;
}
