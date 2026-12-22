import { WaiterRequestStatus } from '@restaurant-saas/shared';
import { BellRing, Check, CheckCircle2, Clock, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { WaiterRequestStatusBadge } from '../components/ui/StatusBadge';
import { useAuth, useStaffRealtime, useToast } from '../contexts/contextStore';
import { ApiClientError } from '../services/apiClient';
import { cn } from '../utils/format';

export function AdminWaiterRequestsPage() {
  const { restaurant } = useAuth();
  const { notify } = useToast();
  const {
    connected,
    waiterRequests,
    pendingWaiterCount,
    waiterLoading,
    waiterError,
    refreshWaiterRequests,
    acknowledgeWaiterRequest,
    resolveWaiterRequest,
  } = useStaffRealtime();

  const [mutatingId, setMutatingId] = useState<string | null>(null);

  const { activeRequests, historyRequests, acknowledgedCount, resolvedCount } = useMemo(() => {
    const active = waiterRequests.filter((req) => req.status !== WaiterRequestStatus.RESOLVED);
    const history = waiterRequests.filter((req) => req.status === WaiterRequestStatus.RESOLVED);
    const acknowledged = active.filter(
      (req) => req.status === WaiterRequestStatus.ACKNOWLEDGED,
    ).length;

    return {
      activeRequests: active,
      historyRequests: history,
      acknowledgedCount: acknowledged,
      resolvedCount: history.length,
    };
  }, [waiterRequests]);

  const handleAcknowledge = async (requestId: string) => {
    setMutatingId(requestId);
    try {
      const updated = await acknowledgeWaiterRequest(requestId);
      notify({
        tone: 'info',
        title: `Table ${updated.table.tableNumber} Acknowledged`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Failed to acknowledge request',
        message: err instanceof ApiClientError ? err.message : 'Unable to acknowledge request.',
      });
    } finally {
      setMutatingId(null);
    }
  };

  const handleResolve = async (requestId: string) => {
    setMutatingId(requestId);
    try {
      const updated = await resolveWaiterRequest(requestId);
      notify({
        tone: 'success',
        title: `Table ${updated.table.tableNumber} Assistance Resolved`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Failed to resolve request',
        message: err instanceof ApiClientError ? err.message : 'Unable to resolve request.',
      });
    } finally {
      setMutatingId(null);
    }
  };

  if (waiterLoading) {
    return <LoadingState message="Loading waiter requests..." />;
  }

  if (waiterError) {
    return (
      <ErrorState
        title="Unable to load waiter requests"
        message={waiterError}
        onRetry={() => void refreshWaiterRequests()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-charcoal">Waiter Requests</h1>
          <p className="text-sm text-muted-ink">
            Monitor and respond to table assistance calls across{' '}
            {restaurant?.name ?? 'your restaurant'}.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium',
              connected
                ? 'border-forest/30 bg-forest-soft text-forest'
                : 'border-amber-gold/30 bg-amber-soft text-amber-gold',
            )}
          >
            {connected ? (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {connected ? 'Live updates connected' : 'Reconnecting...'}
          </span>

          <Button variant="outline" size="sm" onClick={() => void refreshWaiterRequests()}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      <section aria-label="Waiter Request Summary" className="grid gap-4 sm:grid-cols-3">
        <div
          className={cn(
            'rounded-2xl border bg-card p-5',
            pendingWaiterCount > 0
              ? 'border-terracotta bg-terracotta-soft/30'
              : 'border-warm-border',
          )}
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-ink">
            Pending Requests
          </p>
          <p className="mt-2 text-3xl font-bold text-terracotta">{pendingWaiterCount}</p>
        </div>
        <div className="rounded-2xl border border-warm-border bg-card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-ink">
            Acknowledged
          </p>
          <p className="mt-2 text-3xl font-bold text-amber-gold">{acknowledgedCount}</p>
        </div>
        <div className="rounded-2xl border border-warm-border bg-card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-ink">
            Resolved History
          </p>
          <p className="mt-2 text-3xl font-bold text-forest">{resolvedCount}</p>
        </div>
      </section>

      <section aria-label="Active Waiter Requests" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-charcoal">
            Active Requests ({activeRequests.length})
          </h2>
        </div>

        {activeRequests.length === 0 ? (
          <EmptyState
            title="No active waiter requests"
            description="New table assistance calls from customers will appear here in real time."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {activeRequests.map((req) => {
              const isPending = req.status === WaiterRequestStatus.PENDING;
              const isBusy = mutatingId === req.id;

              return (
                <article
                  key={req.id}
                  className={cn(
                    'flex flex-col justify-between rounded-2xl border-2 bg-card p-5 shadow-xs',
                    isPending
                      ? 'border-terracotta bg-terracotta-soft/20'
                      : 'border-amber-gold bg-amber-soft/20',
                  )}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
                            isPending
                              ? 'bg-terracotta text-white'
                              : 'bg-amber-soft text-amber-gold',
                          )}
                        >
                          <BellRing className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div>
                          <p className="text-lg font-bold text-charcoal">
                            Table {req.table.tableNumber}
                          </p>
                          <p className="text-xs font-medium text-muted-ink">
                            {req.restaurant.name}
                          </p>
                        </div>
                      </div>

                      <WaiterRequestStatusBadge status={req.status} />
                    </div>

                    <div className="mt-4 space-y-1.5 text-xs text-muted-ink">
                      <p className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Requested at {new Date(req.requestedAt).toLocaleTimeString()}</span>
                      </p>
                      {req.acknowledgedByStaff ? (
                        <p className="font-medium text-charcoal">
                          Acknowledged by {req.acknowledgedByStaff.name}
                          {req.acknowledgedAt
                            ? ` at ${new Date(req.acknowledgedAt).toLocaleTimeString()}`
                            : ''}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-warm-border pt-4">
                    {isPending ? (
                      <Button
                        size="sm"
                        variant="outline"
                        isLoading={isBusy}
                        onClick={() => void handleAcknowledge(req.id)}
                      >
                        <Check className="h-4 w-4" />
                        Acknowledge Request
                      </Button>
                    ) : null}

                    <Button
                      size="sm"
                      variant="secondary"
                      isLoading={isBusy}
                      onClick={() => void handleResolve(req.id)}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Mark as Resolved
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section
        aria-label="Waiter Request History"
        className="rounded-2xl border border-warm-border bg-card p-5"
      >
        <h2 className="border-b border-warm-border pb-3 text-base font-semibold text-charcoal">
          Request History ({historyRequests.length})
        </h2>

        {historyRequests.length === 0 ? (
          <p className="py-6 text-sm text-muted-ink">No resolved waiter requests yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-warm-border text-xs uppercase text-muted-ink">
                <tr>
                  <th className="py-2 pr-4">Table</th>
                  <th className="py-2 pr-4">Restaurant</th>
                  <th className="py-2 pr-4">Requested</th>
                  <th className="py-2 pr-4">Acknowledged By</th>
                  <th className="py-2 pr-4">Resolved</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-warm-border">
                {historyRequests.map((req) => (
                  <tr key={req.id}>
                    <td className="py-3 pr-4 font-semibold text-charcoal">
                      Table {req.table.tableNumber}
                    </td>
                    <td className="py-3 pr-4 text-muted-ink">{req.restaurant.name}</td>
                    <td className="py-3 pr-4 text-muted-ink">
                      {new Date(req.requestedAt).toLocaleString()}
                    </td>
                    <td className="py-3 pr-4 text-charcoal">
                      {req.acknowledgedByStaff ? req.acknowledgedByStaff.name : '—'}
                    </td>
                    <td className="py-3 pr-4 text-muted-ink">
                      {req.resolvedAt ? new Date(req.resolvedAt).toLocaleTimeString() : '—'}
                      {req.resolvedByStaff ? ` (${req.resolvedByStaff.name})` : ''}
                    </td>
                    <td className="py-3">
                      <WaiterRequestStatusBadge status={req.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
