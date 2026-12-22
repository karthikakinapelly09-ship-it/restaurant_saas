import {
  type OrderDetailDto,
  type OrderRealtimeEventPayload,
  OrderStatus,
  PAYMENT_METHOD_LABELS,
  PaymentStatus,
} from '@restaurant-saas/shared';
import { BellRing, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { ErrorState, LoadingState } from '../components/ui/StateViews';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/ui/StatusBadge';
import { useAuth, useStaffRealtime } from '../contexts/contextStore';
import { useStaffOrderSocket } from '../hooks/useStaffOrderSocket';
import { ApiClientError } from '../services/apiClient';
import { listStaffOrdersApi } from '../services/ordersService';
import { cn, formatCurrency } from '../utils/format';

function upsertOrdersDesc(
  existing: OrderDetailDto[],
  incoming: OrderDetailDto[],
): OrderDetailDto[] {
  const byId = new Map(existing.map((order) => [order.id, order]));
  for (const order of incoming) {
    byId.set(order.id, order);
  }
  return [...byId.values()].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function AdminDashboardPage() {
  const { accessToken, restaurant } = useAuth();
  const { pendingWaiterCount, activeWaiterCount, registerOrderIds } = useStaffRealtime();

  const [orders, setOrders] = useState<OrderDetailDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listStaffOrdersApi({ sort: 'desc', limit: 100 });
      registerOrderIds(data.map((o) => o.id));
      setOrders(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [registerOrderIds]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleOrderEvent = useCallback((payload: OrderRealtimeEventPayload) => {
    setOrders((prev) => upsertOrdersDesc(prev, [payload.order]));
  }, []);

  const handleSyncOrders = useCallback((syncedOrders: OrderDetailDto[]) => {
    if (syncedOrders.length > 0) {
      setOrders((prev) => upsertOrdersDesc(prev, syncedOrders));
    }
  }, []);

  const { connected } = useStaffOrderSocket({
    accessToken,
    onOrderEvent: handleOrderEvent,
    onSyncOrders: handleSyncOrders,
  });

  const metrics = useMemo(() => {
    let activeOrders = 0;
    let newOrders = 0;
    let preparingOrders = 0;
    let readyOrders = 0;
    let completedOrders = 0;
    let pendingPayments = 0;

    for (const order of orders) {
      if (order.orderStatus === OrderStatus.NEW) {
        newOrders += 1;
        activeOrders += 1;
      } else if (
        order.orderStatus === OrderStatus.ACCEPTED ||
        order.orderStatus === OrderStatus.PREPARING
      ) {
        preparingOrders += 1;
        activeOrders += 1;
      } else if (order.orderStatus === OrderStatus.READY) {
        readyOrders += 1;
        activeOrders += 1;
      } else if (order.orderStatus === OrderStatus.SERVED) {
        completedOrders += 1;
      }

      if (
        order.paymentStatus === PaymentStatus.PENDING &&
        order.orderStatus !== OrderStatus.CANCELLED
      ) {
        pendingPayments += 1;
      }
    }

    return {
      activeOrders,
      newOrders,
      preparingOrders,
      readyOrders,
      completedOrders,
      pendingPayments,
    };
  }, [orders]);

  const activeList = useMemo(
    () =>
      orders
        .filter(
          (o) => o.orderStatus !== OrderStatus.SERVED && o.orderStatus !== OrderStatus.CANCELLED,
        )
        .slice(0, 6),
    [orders],
  );

  const pendingPaymentList = useMemo(
    () =>
      orders
        .filter(
          (o) =>
            o.paymentStatus === PaymentStatus.PENDING && o.orderStatus !== OrderStatus.CANCELLED,
        )
        .slice(0, 6),
    [orders],
  );

  if (loading) {
    return <LoadingState message="Loading restaurant overview..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Unable to load dashboard"
        message={error}
        onRetry={() => void loadOrders()}
      />
    );
  }

  const currency = restaurant?.currency ?? 'INR';

  const summaryCards = [
    { label: 'Active Orders', value: metrics.activeOrders, tone: 'text-charcoal' },
    { label: 'New Orders', value: metrics.newOrders, tone: 'text-terracotta' },
    { label: 'Preparing', value: metrics.preparingOrders, tone: 'text-amber-gold' },
    { label: 'Ready to Serve', value: metrics.readyOrders, tone: 'text-forest' },
    { label: 'Completed (Served)', value: metrics.completedOrders, tone: 'text-charcoal' },
    { label: 'Pending Payments', value: metrics.pendingPayments, tone: 'text-amber-gold' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-charcoal">Operations Overview</h1>
          <p className="text-sm text-muted-ink">
            Live order preparation and payment status across {restaurant?.name ?? 'your restaurant'}
            .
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

          <Button variant="outline" size="sm" onClick={() => void loadOrders()}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      <section
        aria-label="Operational Metrics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {summaryCards.map((card) => (
          <div key={card.label} className="rounded-2xl border border-warm-border bg-card p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-ink">
              {card.label}
            </p>
            <p className={cn('mt-2 text-3xl font-bold', card.tone)}>{card.value}</p>
          </div>
        ))}
      </section>

      {activeWaiterCount > 0 ? (
        <section
          aria-label="Pending Waiter Assistance"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-terracotta bg-terracotta-soft/35 p-4 sm:px-6"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terracotta text-white">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-bold text-charcoal">
                {pendingWaiterCount > 0
                  ? `${pendingWaiterCount} pending waiter ${pendingWaiterCount === 1 ? 'request' : 'requests'}`
                  : `${activeWaiterCount} active waiter ${activeWaiterCount === 1 ? 'request' : 'requests'}`}
              </p>
              <p className="text-xs text-muted-ink">
                Customers at dining tables are waiting for staff assistance.
              </p>
            </div>
          </div>

          <Link to="/admin/waiter-requests">
            <Button size="sm">Open Waiter Requests</Button>
          </Link>
        </section>
      ) : null}

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-warm-border bg-card p-5">
          <div className="flex items-center justify-between border-b border-warm-border pb-3">
            <h2 className="text-base font-semibold text-charcoal">Active Orders</h2>
            <Link
              to="/admin/orders"
              className="text-xs font-semibold text-terracotta hover:text-terracotta-hover"
            >
              Manage all orders →
            </Link>
          </div>

          {activeList.length === 0 ? (
            <p className="py-6 text-sm text-muted-ink">No active orders right now.</p>
          ) : (
            <ul className="divide-y divide-warm-border">
              {activeList.map((order) => (
                <li key={order.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-charcoal">
                      Order #{order.orderNumber} • Table {order.table.tableNumber}
                    </p>
                    <p className="text-xs text-muted-ink">
                      {order.items.length} items • {formatCurrency(order.totalAmount, currency)}
                    </p>
                  </div>
                  <OrderStatusBadge status={order.orderStatus} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-warm-border bg-card p-5">
          <div className="flex items-center justify-between border-b border-warm-border pb-3">
            <h2 className="text-base font-semibold text-charcoal">Pending Payments</h2>
            <Link
              to="/admin/payments"
              className="text-xs font-semibold text-terracotta hover:text-terracotta-hover"
            >
              Verify payments →
            </Link>
          </div>

          {pendingPaymentList.length === 0 ? (
            <p className="py-6 text-sm text-muted-ink">All active orders are paid.</p>
          ) : (
            <ul className="divide-y divide-warm-border">
              {pendingPaymentList.map((order) => (
                <li key={order.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-charcoal">
                      Order #{order.orderNumber} • Table {order.table.tableNumber}
                    </p>
                    <p className="text-xs text-muted-ink">
                      {PAYMENT_METHOD_LABELS[order.paymentMethod]} •{' '}
                      {formatCurrency(order.totalAmount, currency)}
                    </p>
                  </div>
                  <PaymentStatusBadge status={order.paymentStatus} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
