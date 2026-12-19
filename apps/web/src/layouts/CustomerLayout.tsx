import { UtensilsCrossed } from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import { useCustomerQr } from '../contexts/contextStore';

export function CustomerLayout() {
  const { menuData } = useCustomerQr();

  return (
    <div className="flex min-h-screen flex-col bg-cream text-charcoal">
      <header className="sticky top-0 z-30 border-b border-warm-border bg-card">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            {menuData?.restaurant?.logoUrl ? (
              <img
                src={menuData.restaurant.logoUrl}
                alt={menuData.restaurant.name}
                className="h-9 w-9 shrink-0 rounded-lg border border-warm-border object-cover"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-terracotta text-white">
                <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-base font-semibold text-charcoal">
                {menuData?.restaurant?.name ?? 'TableFlow Menu'}
              </p>
              <p className="truncate text-xs text-muted-ink">
                {menuData?.table?.tableNumber
                  ? `Table ${menuData.table.tableNumber}`
                  : 'Digital Table Ordering'}
              </p>
            </div>
          </div>

          <Link to="/" className="shrink-0 text-xs font-medium text-muted-ink hover:text-charcoal">
            Switch Portal
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
