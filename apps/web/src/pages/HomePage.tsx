import { ArrowRight, ChefHat, LayoutDashboard, QrCode, UtensilsCrossed } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HealthBadge } from '../components/HealthBadge';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

export function HomePage() {
  const navigate = useNavigate();
  const [qrInput, setQrInput] = useState('');

  function handleOpenQrMenu(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = qrInput.trim();
    if (!trimmed) {
      return;
    }
    navigate(`/menu/${encodeURIComponent(trimmed)}`);
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream text-charcoal">
      <header className="border-b border-warm-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-terracotta text-white">
              <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-base font-semibold leading-tight text-charcoal">
                TableFlow
              </span>
              <span className="block text-xs text-muted-ink">Digital Dining &amp; Operations</span>
            </div>
          </div>

          <HealthBadge />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-8 px-4 py-10 sm:px-6">
        <section className="rounded-2xl border border-warm-border bg-card p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-terracotta">
            Restaurant Platform
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-charcoal">
            Everything Your Restaurant Needs
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-ink">
            Manage table QR ordering, live kitchen tickets, and daily restaurant operations in one
            place. Choose how you would like to continue below.
          </p>
        </section>

        <section className="grid gap-5 md:grid-cols-3">
          <div className="flex flex-col justify-between rounded-2xl border border-warm-border bg-card p-6">
            <div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-terracotta-soft text-terracotta">
                <QrCode className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-charcoal">Customer QR Menu</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-ink">
                Browse the digital menu, customize dishes, and place orders directly from your
                table.
              </p>
            </div>

            <form onSubmit={handleOpenQrMenu} className="mt-5 space-y-2.5">
              <Input
                placeholder="Enter table QR code"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                aria-label="Table QR code"
              />
              <Button type="submit" className="w-full" disabled={!qrInput.trim()}>
                Open Table Menu
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </div>

          <Link
            to="/kitchen/login"
            className="group flex flex-col justify-between rounded-2xl border border-warm-border bg-card p-6 transition-colors hover:border-terracotta"
          >
            <div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-soft text-amber-gold">
                <ChefHat className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-charcoal">Kitchen Display System</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-ink">
                Live order board for kitchen staff to accept, prepare, and serve dishes on time.
              </p>
            </div>

            <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-terracotta group-hover:text-terracotta-hover">
              <span>Kitchen Staff Sign In</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>

          <Link
            to="/admin/login"
            className="group flex flex-col justify-between rounded-2xl border border-warm-border bg-card p-6 transition-colors hover:border-terracotta"
          >
            <div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest-soft text-forest">
                <LayoutDashboard className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-charcoal">Admin Dashboard</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-ink">
                Owner and manager portal for orders, menus, tables, payments, and restaurant
                settings.
              </p>
            </div>

            <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-terracotta group-hover:text-terracotta-hover">
              <span>Admin &amp; Owner Sign In</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>
        </section>
      </main>
    </div>
  );
}
