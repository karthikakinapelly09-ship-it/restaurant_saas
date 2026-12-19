import {
  type OrderDetailDto,
  type OrderRealtimeEventPayload,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PaymentStatus,
} from '@restaurant-saas/shared';
import { CheckCircle, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../contexts/contextStore';
import { useStaffOrderSocket } from '../hooks/useStaffOrderSocket';
import { ApiClientError } from '../services/apiClient';
import { listStaffOrdersApi } from '../services/ordersService';
import { cn, formatCurrency } from '../utils/format';
import { PaymentVerifyModal } from './PaymentVerifyModal';

type PaymentFilter = 'PENDING' | 'VERIFIED' | 'FAILED' | 'ALL';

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

export function AdminPaymentsPage() {
  const { accessToken, restaurant } = useAuth();
  const [orders, setOrders] = useState<OrderDetailDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<PaymentFilter>('PENDING');
  const [selectedOrder, setSelectedOrder] = useState<OrderDetailDto | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listStaffOrdersApi({ sort: 'desc', limit: 100 });
      setOrders(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load payment records.');
    } finally {
      setLoading(false);
    }
  }, []);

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

  useStaffOrderSocket({
    accessToken,
    onOrderEvent: handleOrderEvent,
    onSyncOrders: handleSyncOrders,
  });

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      switch (filter) {
        case 'PENDING':
          return order.paymentStatus === PaymentStatus.PENDING;
        case 'VERIFIED':
          return (
            order.paymentStatus === PaymentStatus.PAID ||
            order.paymentStatus === PaymentStatus.REFUNDED
          );
        case 'FAILED':
          return order.paymentStatus === PaymentStatus.FAILED;
        default:
          return true;
      }
    });
  }, [orders, filter]);

  if (loading) {
    return <LoadingState message="Loading payments..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Unable to load payments"
        message={error}
        onRetry={() => void loadOrders()}
      />
    );
  }

  const currency = restaurant?.currency ?? 'INR';

  const filterTabs: Array<{ key: PaymentFilter; label: string }> = [
    { key: 'PENDING', label: 'Pending Payments' },
    { key: 'VERIFIED', label: 'Verified & Refunded' },
    { key: 'FAILED', label: 'Failed' },
    { key: 'ALL', label: 'All' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-charcoal">Payment Verification</h1>
          <p className="text-sm text-muted-ink">
            Manually verify Counter, Cash at Table, and UPI payments independently from food
            preparation status.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadOrders()}>
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {filterTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={cn(
              'cursor-pointer rounded-xl px-4 py-2 text-sm font-medium transition-colors',
              filter === tab.key
                ? 'bg-terracotta text-white'
                : 'border border-warm-border bg-card text-charcoal hover:bg-muted-surface',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filteredOrders.length === 0 ? (
        <EmptyState
          title="No payments in this view"
          description="Orders matching this payment filter will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-warm-border bg-card">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-warm-border bg-muted-surface/50 text-xs uppercase tracking-wider text-muted-ink">
              <tr>
                <th className="px-4 py-3 font-semibold">Order</th>
                <th className="px-4 py-3 font-semibold">Table</th>
                <th className="px-4 py-3 font-semibold">Method</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Payment Status</th>
                <th className="px-4 py-3 font-semibold">Prep Status</th>
                <th className="px-4 py-3 font-semibold">Reference / Verified</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-warm-border">
              {filteredOrders.map((order) => {
                const latestPayment = order.payments[order.payments.length - 1];
                return (
                  <tr key={order.id} className="hover:bg-cream/50">
                    <td className="px-4 py-3.5 font-semibold text-charcoal">
                      #{order.orderNumber}
                    </td>
                    <td className="px-4 py-3.5 text-charcoal">Table {order.table.tableNumber}</td>
                    <td className="px-4 py-3.5 text-charcoal">
                      {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-charcoal">
                      {formatCurrency(order.totalAmount, currency)}
                    </td>
                    <td className="px-4 py-3.5">
                      <PaymentStatusBadge status={order.paymentStatus} />
                    </td>
                    <td className="px-4 py-3.5">
                      <OrderStatusBadge status={order.orderStatus} />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-muted-ink">
                      {latestPayment?.transactionReference ? (
                        <p className="font-mono text-charcoal">
                          {latestPayment.transactionReference}
                        </p>
                      ) : null}
                      {latestPayment?.verifiedAt ? (
                        <p>Verified {new Date(latestPayment.verifiedAt).toLocaleString()}</p>
                      ) : (
                        <span>{PAYMENT_STATUS_LABELS[order.paymentStatus]}</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Button
                        size="sm"
                        variant={
                          order.paymentStatus === PaymentStatus.PENDING ? 'primary' : 'outline'
                        }
                        onClick={() => setSelectedOrder(order)}
                      >
                        <CheckCircle className="h-3.5 w-3.5" />
                        Verify / Update
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <PaymentVerifyModal
        order={selectedOrder}
        currency={currency}
        onClose={() => setSelectedOrder(null)}
        onUpdated={(updated) => setOrders((prev) => upsertOrdersDesc(prev, [updated]))}
      />
    </div>
  );
}
