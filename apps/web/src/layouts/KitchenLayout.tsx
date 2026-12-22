import { ChefHat, LogOut } from 'lucide-react';
import { Outlet, useNavigate } from 'react-router-dom';
import { SoundControlButton } from '../components/SoundControlButton';
import { Button } from '../components/ui/Button';
import { StaffRoleBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../contexts/contextStore';
import { StaffRealtimeProvider } from '../contexts/StaffRealtimeContext';

function KitchenLayoutShell() {
  const { staff, restaurant, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col bg-cream text-charcoal">
      <header className="border-b border-warm-border bg-charcoal text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-terracotta text-white">
              <ChefHat className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-semibold leading-tight">
                {restaurant?.name ?? 'Kitchen Display'}
              </h1>
              <p className="text-xs text-white/75">Kitchen Display System (KDS)</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SoundControlButton variant="dark" />
            {staff ? (
              <div className="hidden items-center gap-2 sm:flex">
                <span className="text-sm text-white/90">{staff.name}</span>
                <StaffRoleBadge role={staff.role} />
              </div>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              className="border-white/25 bg-transparent text-white hover:bg-white/10"
              onClick={() => {
                logout();
                navigate('/kitchen/login', { replace: true });
              }}
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}

export function KitchenLayout() {
  return (
    <StaffRealtimeProvider>
      <KitchenLayoutShell />
    </StaffRealtimeProvider>
  );
}
