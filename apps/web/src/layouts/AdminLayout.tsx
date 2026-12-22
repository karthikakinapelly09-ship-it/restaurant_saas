import { StaffRole } from '@restaurant-saas/shared';
import {
  BellRing,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Settings,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { SoundControlButton } from '../components/SoundControlButton';
import { Button } from '../components/ui/Button';
import { StaffRoleBadge } from '../components/ui/StatusBadge';
import { useAuth, useStaffRealtime } from '../contexts/contextStore';
import { StaffRealtimeProvider } from '../contexts/StaffRealtimeContext';
import { cn } from '../utils/format';

interface AdminNavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles: readonly StaffRole[];
}

const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  {
    to: '/admin/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: [StaffRole.OWNER, StaffRole.ADMIN, StaffRole.WAITER],
  },
  {
    to: '/admin/orders',
    label: 'Orders',
    icon: ClipboardList,
    roles: [StaffRole.OWNER, StaffRole.ADMIN, StaffRole.WAITER],
  },
  {
    to: '/admin/waiter-requests',
    label: 'Waiter Requests',
    icon: BellRing,
    roles: [StaffRole.OWNER, StaffRole.ADMIN, StaffRole.WAITER],
  },
  {
    to: '/admin/menu',
    label: 'Menu',
    icon: UtensilsCrossed,
    roles: [StaffRole.OWNER, StaffRole.ADMIN],
  },
  {
    to: '/admin/tables',
    label: 'Tables & QR',
    icon: QrCode,
    roles: [StaffRole.OWNER, StaffRole.ADMIN],
  },
  {
    to: '/admin/payments',
    label: 'Payments',
    icon: CreditCard,
    roles: [StaffRole.OWNER, StaffRole.ADMIN, StaffRole.WAITER],
  },
  {
    to: '/admin/staff',
    label: 'Staff',
    icon: Users,
    roles: [StaffRole.OWNER, StaffRole.ADMIN],
  },
  {
    to: '/admin/settings',
    label: 'Settings',
    icon: Settings,
    roles: [StaffRole.OWNER, StaffRole.ADMIN],
  },
];

function AdminLayoutShell() {
  const { staff, restaurant, logout } = useAuth();
  const { pendingWaiterCount } = useStaffRealtime();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleItems = ADMIN_NAV_ITEMS.filter((item) =>
    staff ? item.roles.includes(staff.role) : false,
  );

  return (
    <div className="flex min-h-screen flex-col bg-cream text-charcoal lg:flex-row">
      <aside className="border-b border-warm-border bg-card lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-4 py-4 lg:border-b lg:border-warm-border">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-terracotta text-white">
              <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-charcoal">
                {restaurant?.name ?? 'Restaurant Admin'}
              </p>
              <p className="truncate text-xs text-muted-ink">Admin Portal</p>
            </div>
          </div>

          <button
            type="button"
            className="rounded-lg p-2 text-charcoal hover:bg-muted-surface lg:hidden"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        <nav
          aria-label="Admin Navigation"
          className={cn(
            'space-y-1 px-3 py-3 lg:block',
            mobileMenuOpen ? 'block border-t border-warm-border' : 'hidden',
          )}
        >
          {visibleItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-terracotta text-white' : 'text-charcoal hover:bg-muted-surface',
                )
              }
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </span>
              {to === '/admin/waiter-requests' && pendingWaiterCount > 0 ? (
                <span
                  aria-label={`${pendingWaiterCount} pending waiter requests`}
                  className="inline-flex min-w-5 items-center justify-center rounded-full bg-amber-gold px-1.5 py-0.5 text-xs font-bold text-charcoal"
                >
                  {pendingWaiterCount}
                </span>
              ) : null}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-warm-border bg-card px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2 text-sm text-muted-ink">
            <span>Restaurant Code:</span>
            <span className="font-semibold text-charcoal">{restaurant?.slug ?? '—'}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SoundControlButton variant="light" />
            {staff ? (
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-charcoal">{staff.name}</span>
                <StaffRoleBadge role={staff.role} />
              </div>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                logout();
                navigate('/admin/login', { replace: true });
              }}
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function AdminLayout() {
  return (
    <StaffRealtimeProvider>
      <AdminLayoutShell />
    </StaffRealtimeProvider>
  );
}
