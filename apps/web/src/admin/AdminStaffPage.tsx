import { Users } from 'lucide-react';
import { StaffRoleBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../contexts/contextStore';

export function AdminStaffPage() {
  const { staff, restaurant } = useAuth();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-charcoal">Staff Management</h1>
        <p className="text-sm text-muted-ink">
          Manage restaurant staff roles and accounts for {restaurant?.name ?? 'your restaurant'}.
        </p>
      </div>

      {staff ? (
        <section className="rounded-2xl border border-warm-border bg-card p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-ink">
            Current Authenticated Account
          </h2>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-base font-semibold text-charcoal">{staff.name}</p>
              <p className="text-sm text-muted-ink">{staff.email}</p>
            </div>
            <StaffRoleBadge role={staff.role} />
          </div>
        </section>
      ) : null}

      <section className="rounded-2xl border border-warm-border bg-card p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-soft text-amber-gold">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-charcoal">
              Staff CRUD Backend API Not Yet Implemented
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-ink">
              The Phase 2 backend provides staff authentication (<code>/api/auth/login</code> and{' '}
              <code>/api/auth/me</code>) and role enforcement, but does not expose{' '}
              <code>/api/staff</code> endpoints for creating, listing, updating, or deactivating
              staff members yet.
            </p>
            <p className="mt-2 text-xs text-muted-ink">
              Recommendation: add a dedicated tenant-scoped backend module for{' '}
              <code>GET/POST/PATCH /api/staff</code> restricted to <code>OWNER</code> and{' '}
              <code>ADMIN</code> roles before enabling staff management actions here.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
