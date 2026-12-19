import {
  ALLOWED_ORDER_STATUS_TRANSITIONS,
  ORDER_STATUS_LABELS,
  type OrderDetailDto,
  type OrderRealtimeEventPayload,
  OrderStatus,
  SOCKET_EVENTS,
} from '@restaurant-saas/shared';
import { Clock, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { OrderStatusBadge } from '../components/ui/StatusBadge';
import { useAuth, useToast } from '../contexts/contextStore';
import { useStaffOrderSocket } from '../hooks/useStaffOrderSocket';
import { ApiClientError } from '../services/apiClient';
import { listStaffOrdersApi, updateOrderStatusApi } from '../services/ordersService';
import { cn } from '../utils/format';

type QueueFilter = 'ACTIVE' | 'HISTORY';

const NEXT_ACTION_LABELS: Partial<Record<OrderStatus, string>> = {
  [OrderStatus.ACCEPTED]: 'Accept Order',
  [OrderStatus.PREPARING]: 'Start Preparing',
  [OrderStatus.READY]: 'Mark Ready',
  [OrderStatus.SERVED]: 'Mark Served',
};

const CARD_ACCENT_BORDERS: Record<OrderStatus, string> = {
  [OrderStatus.NEW]: 'border-terracotta',
  [OrderStatus.ACCEPTED]: 'border-amber-gold',
  [OrderStatus.PREPARING]: 'border-amber-gold',
  [OrderStatus.READY]: 'border-forest',
  [OrderStatus.SERVED]: 'border-warm-border',
  [OrderStatus.CANCELLED]: 'border-crimson/50',
};

function mergeOrdersChronological(
  existing: OrderDetailDto[],
  incoming: OrderDetailDto[],
): OrderDetailDto[] {
  const byId = new Map(existing.map((order) => [order.id, order]));
  for (const order of incoming) {
    byId.set(order.id, order);
  }
  return [...byId.values()].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

function formatElapsedTime(createdAtIso: string, nowMs: number): string {
  const diffMinutes = Math.max(0, Math.floor((nowMs - new Date(createdAtIso).getTime()) / 60_000));
  if (diffMinutes < 1) {
    return 'Just now';
  }
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }
  const hours = Math.floor(diffMinutes / 60);
  const mins = diffMinutes % 60;
  return `${hours}h ${mins}m ago`;
}

export function KitchenOrdersPage() {
  const { accessToken } = useAuth();
  const { notify } = useToast();

  const [orders, setOrders] = useState<OrderDetailDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('ACTIVE');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listStaffOrdersApi({ sort: 'asc', limit: 100 });
      setOrders(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load kitchen orders right now.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const handleOrderEvent = useCallback(
    (payload: OrderRealtimeEventPayload) => {
      setOrders((prev) => mergeOrdersChronological(prev, [payload.order]));

      if (payload.event === SOCKET_EVENTS.NEW_ORDER) {
        notify({
          tone: 'info',
          title: `New Order #${payload.order.orderNumber}`,
          message: `Table ${payload.order.table.tableNumber} • ${payload.order.items.length} items`,
        });
      } else if (payload.event === SOCKET_EVENTS.ORDER_CANCELLED) {
        notify({
          tone: 'warning',
          title: `Order #${payload.order.orderNumber} Cancelled`,
          message: `Table ${payload.order.table.tableNumber}`,
        });
      }
    },
    [notify],
  );

  const handleSyncOrders = useCallback((syncedOrders: OrderDetailDto[]) => {
    if (syncedOrders.length > 0) {
      setOrders((prev) => mergeOrdersChronological(prev, syncedOrders));
    }
  }, []);

  const { connected } = useStaffOrderSocket({
    accessToken,
    activeOnly: false,
    onOrderEvent: handleOrderEvent,
    onSyncOrders: handleSyncOrders,
  });

  const handleAdvanceStatus = async (orderId: string, nextStatus: OrderStatus) => {
    setUpdatingOrderId(orderId);
    try {
      const updated = await updateOrderStatusApi(orderId, nextStatus);
      setOrders((prev) => mergeOrdersChronological(prev, [updated]));
      notify({
        tone: 'success',
        title: `Order #${updated.orderNumber} → ${ORDER_STATUS_LABELS[updated.orderStatus]}`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Status update failed',
        message: err instanceof ApiClientError ? err.message : 'Unable to update order status.',
      });
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const counts = useMemo(() => {
    let active = 0;
    let history = 0;
    let newCount = 0;
    let preparingCount = 0;
    let readyCount = 0;

    for (const order of orders) {
      if (order.orderStatus === OrderStatus.SERVED || order.orderStatus === OrderStatus.CANCELLED) {
        history += 1;
      } else {
        active += 1;
      }

      if (order.orderStatus === OrderStatus.NEW) {
        newCount += 1;
      } else if (
        order.orderStatus === OrderStatus.ACCEPTED ||
        order.orderStatus === OrderStatus.PREPARING
      ) {
        preparingCount += 1;
      } else if (order.orderStatus === OrderStatus.READY) {
        readyCount += 1;
      }
    }

    return { active, history, newCount, preparingCount, readyCount };
  }, [orders]);

  const visibleOrders = useMemo(() => {
    return orders.filter((order) => {
      const isTerminal =
        order.orderStatus === OrderStatus.SERVED || order.orderStatus === OrderStatus.CANCELLED;
      return queueFilter === 'ACTIVE' ? !isTerminal : isTerminal;
    });
  }, [orders, queueFilter]);

  if (loading) {
    return <LoadingState message="Loading kitchen queue..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Unable to load kitchen queue"
        message={error}
        onRetry={() => void loadOrders()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-warm-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setQueueFilter('ACTIVE')}
            className={cn(
              'cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors',
              queueFilter === 'ACTIVE'
                ? 'bg-terracotta text-white'
                : 'bg-muted-surface text-charcoal hover:bg-warm-border/50',
            )}
          >
            Active Queue ({counts.active})
          </button>
          <button
            type="button"
            onClick={() => setQueueFilter('HISTORY')}
            className={cn(
              'cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors',
              queueFilter === 'HISTORY'
                ? 'bg-terracotta text-white'
                : 'bg-muted-surface text-charcoal hover:bg-warm-border/50',
            )}
          >
            Served &amp; Cancelled ({counts.history})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden items-center gap-3 text-sm font-medium text-charcoal sm:flex">
            <span className="rounded-lg bg-terracotta-soft px-3 py-1 text-terracotta">
              New: {counts.newCount}
            </span>
            <span className="rounded-lg bg-amber-soft px-3 py-1 text-amber-gold">
              In Prep: {counts.preparingCount}
            </span>
            <span className="rounded-lg bg-forest-soft px-3 py-1 text-forest">
              Ready: {counts.readyCount}
            </span>
          </div>

          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold',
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
            {connected ? 'Live' : 'Reconnecting...'}
          </span>

          <Button variant="outline" size="md" onClick={() => void loadOrders()}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </section>

      {visibleOrders.length === 0 ? (
        <EmptyState
          title={
            queueFilter === 'ACTIVE'
              ? 'No active orders in kitchen queue'
              : 'No completed or cancelled orders'
          }
          description={
            queueFilter === 'ACTIVE'
              ? 'Incoming customer orders will appear here automatically in real time.'
              : 'Orders marked Served or Cancelled will appear here.'
          }
        />
      ) : (
        <section
          aria-label="Kitchen Order Tickets"
          className="grid gap-5 md:grid-cols-2 xl:grid-cols-3"
        >
          {visibleOrders.map((order) => {
            const allowedTransitions = ALLOWED_ORDER_STATUS_TRANSITIONS[order.orderStatus];
            const nextStatus = allowedTransitions[0];
            const actionLabel = nextStatus ? NEXT_ACTION_LABELS[nextStatus] : undefined;

            return (
              <article
                key={order.id}
                className={cn(
                  'flex flex-col justify-between rounded-2xl border-2 bg-card p-5 shadow-xs',
                  CARD_ACCENT_BORDERS[order.orderStatus],
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-3 border-b border-warm-border pb-4">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="text-2xl font-bold tracking-tight text-charcoal">
                          #{order.orderNumber}
                        </span>
                        <span className="rounded-lg bg-muted-surface px-2.5 py-1 text-sm font-semibold text-charcoal">
                          Table {order.table.tableNumber}
                        </span>
                      </div>
                      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-ink">
                        <Clock className="h-4 w-4" aria-hidden="true" />
                        <span>{new Date(order.createdAt).toLocaleTimeString()}</span>
                        <span>•</span>
                        <span className="font-medium text-charcoal">
                          {formatElapsedTime(order.createdAt, nowMs)}
                        </span>
                      </p>
                    </div>

                    <OrderStatusBadge status={order.orderStatus} />
                  </div>

                  <ul className="mt-4 space-y-3">
                    {order.items.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-xl border border-warm-border/70 bg-cream/60 px-3.5 py-2.5"
                      >
                        <div className="flex items-baseline gap-2.5">
                          <span className="text-lg font-bold text-terracotta">
                            {item.quantity}×
                          </span>
                          <span className="text-base font-semibold text-charcoal">
                            {item.itemName}
                          </span>
                        </div>
                        {item.specialInstructions ? (
                          <p className="mt-1 pl-7 text-sm font-medium text-amber-gold">
                            Note: {item.specialInstructions}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>

                  {order.specialInstructions ? (
                    <div className="mt-4 rounded-xl border border-amber-gold/35 bg-amber-soft/60 px-3.5 py-2.5 text-sm font-medium text-charcoal">
                      <span className="font-bold">Order Note:</span> {order.specialInstructions}
                    </div>
                  ) : null}
                </div>

                {nextStatus && actionLabel ? (
                  <div className="mt-5 border-t border-warm-border pt-4">
                    <Button
                      size="lg"
                      variant={nextStatus === OrderStatus.READY ? 'secondary' : 'primary'}
                      className="w-full py-3.5 text-base font-semibold"
                      isLoading={updatingOrderId === order.id}
                      onClick={() => void handleAdvanceStatus(order.id, nextStatus)}
                    >
                      {actionLabel}
                    </Button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
