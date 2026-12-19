import {
  ALLOWED_ORDER_STATUS_TRANSITIONS,
  ORDER_STATUS_LABELS,
  type OrderDetailDto,
  type OrderRealtimeEventPayload,
  OrderStatus,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PaymentStatus,
  SOCKET_EVENTS,
  StaffRole,
} from '@restaurant-saas/shared';
import { Eye, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Modal } from '../components/ui/Modal';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/ui/StatusBadge';
import { useAuth, useToast } from '../contexts/contextStore';
import { useStaffOrderSocket } from '../hooks/useStaffOrderSocket';
import { ApiClientError } from '../services/apiClient';
import {
  cancelStaffOrderApi,
  listStaffOrdersApi,
  updateOrderStatusApi,
} from '../services/ordersService';
import { cn, formatCurrency } from '../utils/format';
import { PaymentVerifyModal } from './PaymentVerifyModal';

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

function canStaffAdvanceTo(role: StaffRole | undefined, nextStatus: OrderStatus): boolean {
  if (!role) {
    return false;
  }
  if (role === StaffRole.OWNER || role === StaffRole.ADMIN) {
    return true;
  }
  if (role === StaffRole.WAITER) {
    return nextStatus === OrderStatus.SERVED;
  }
  return false;
}

function canStaffCancelOrder(role: StaffRole | undefined, currentStatus: OrderStatus): boolean {
  if (!role) {
    return false;
  }
  if (currentStatus === OrderStatus.SERVED || currentStatus === OrderStatus.CANCELLED) {
    return false;
  }
  if (role === StaffRole.OWNER || role === StaffRole.ADMIN) {
    return true;
  }
  if (role === StaffRole.WAITER) {
    return currentStatus === OrderStatus.NEW || currentStatus === OrderStatus.ACCEPTED;
  }
  return false;
}

export function AdminOrdersPage() {
  const { accessToken, restaurant, staff } = useAuth();
  const { notify } = useToast();

  const [orders, setOrders] = useState<OrderDetailDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'ALL'>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<PaymentStatus | 'ALL'>('ALL');

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [paymentModalOrder, setPaymentModalOrder] = useState<OrderDetailDto | null>(null);
  const [cancelTargetOrder, setCancelTargetOrder] = useState<OrderDetailDto | null>(null);
  const [mutatingOrderId, setMutatingOrderId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listStaffOrdersApi({ sort: 'desc', limit: 100 });
      setOrders(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleOrderEvent = useCallback(
    (payload: OrderRealtimeEventPayload) => {
      setOrders((prev) => upsertOrdersDesc(prev, [payload.order]));
      if (payload.event === SOCKET_EVENTS.NEW_ORDER) {
        notify({
          tone: 'info',
          title: `New Order #${payload.order.orderNumber}`,
          message: `Table ${payload.order.table.tableNumber}`,
        });
      }
    },
    [notify],
  );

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

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (statusFilter !== 'ALL' && order.orderStatus !== statusFilter) {
        return false;
      }
      if (paymentFilter !== 'ALL' && order.paymentStatus !== paymentFilter) {
        return false;
      }
      return true;
    });
  }, [orders, statusFilter, paymentFilter]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId],
  );

  const handleAdvanceStatus = async (orderId: string, nextStatus: OrderStatus) => {
    setMutatingOrderId(orderId);
    try {
      const updated = await updateOrderStatusApi(orderId, nextStatus);
      setOrders((prev) => upsertOrdersDesc(prev, [updated]));
      notify({
        tone: 'success',
        title: `Order #${updated.orderNumber} updated`,
        message: `Preparation status: ${ORDER_STATUS_LABELS[updated.orderStatus]}`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Status update failed',
        message: err instanceof ApiClientError ? err.message : 'Unable to update order status.',
      });
    } finally {
      setMutatingOrderId(null);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTargetOrder) {
      return;
    }
    setMutatingOrderId(cancelTargetOrder.id);
    try {
      const updated = await cancelStaffOrderApi(cancelTargetOrder.id);
      setOrders((prev) => upsertOrdersDesc(prev, [updated]));
      notify({
        tone: 'warning',
        title: `Order #${updated.orderNumber} cancelled`,
      });
      setCancelTargetOrder(null);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Cancellation failed',
        message: err instanceof ApiClientError ? err.message : 'Unable to cancel order.',
      });
    } finally {
      setMutatingOrderId(null);
    }
  };

  if (loading) {
    return <LoadingState message="Loading restaurant orders..." />;
  }

  if (error) {
    return (
      <ErrorState title="Unable to load orders" message={error} onRetry={() => void loadOrders()} />
    );
  }

  const currency = restaurant?.currency ?? 'INR';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-charcoal">Order Management</h1>
          <p className="text-sm text-muted-ink">
            Monitor and manage all table orders. Preparation and payment statuses are tracked
            independently.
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
            {connected ? 'Live' : 'Reconnecting...'}
          </span>

          <Button variant="outline" size="sm" onClick={() => void loadOrders()}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-warm-border bg-card p-4">
        <div className="flex items-center gap-2">
          <label htmlFor="order-status-filter" className="text-xs font-semibold text-muted-ink">
            Preparation:
          </label>
          <select
            id="order-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as OrderStatus | 'ALL')}
            className="rounded-lg border border-warm-border bg-card px-3 py-1.5 text-sm text-charcoal"
          >
            <option value="ALL">All Statuses</option>
            {Object.values(OrderStatus).map((status) => (
              <option key={status} value={status}>
                {ORDER_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="payment-status-filter" className="text-xs font-semibold text-muted-ink">
            Payment:
          </label>
          <select
            id="payment-status-filter"
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as PaymentStatus | 'ALL')}
            className="rounded-lg border border-warm-border bg-card px-3 py-1.5 text-sm text-charcoal"
          >
            <option value="ALL">All Payments</option>
            {Object.values(PaymentStatus).map((status) => (
              <option key={status} value={status}>
                {PAYMENT_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
      </section>

      {filteredOrders.length === 0 ? (
        <EmptyState
          title="No orders match your filters"
          description="Incoming table orders will appear here automatically."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-warm-border bg-card">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-warm-border bg-muted-surface/50 text-xs uppercase tracking-wider text-muted-ink">
              <tr>
                <th className="px-4 py-3 font-semibold">Order</th>
                <th className="px-4 py-3 font-semibold">Table</th>
                <th className="px-4 py-3 font-semibold">Items</th>
                <th className="px-4 py-3 font-semibold">Total</th>
                <th className="px-4 py-3 font-semibold">Prep Status</th>
                <th className="px-4 py-3 font-semibold">Payment</th>
                <th className="px-4 py-3 font-semibold">Created</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-warm-border">
              {filteredOrders.map((order) => (
                <tr key={order.id} className="hover:bg-cream/50">
                  <td className="px-4 py-3.5 font-semibold text-charcoal">#{order.orderNumber}</td>
                  <td className="px-4 py-3.5 text-charcoal">Table {order.table.tableNumber}</td>
                  <td className="px-4 py-3.5 text-muted-ink">
                    {order.items.map((item) => `${item.quantity}× ${item.itemName}`).join(', ')}
                  </td>
                  <td className="px-4 py-3.5 font-semibold text-charcoal">
                    {formatCurrency(order.totalAmount, currency)}
                  </td>
                  <td className="px-4 py-3.5">
                    <OrderStatusBadge status={order.orderStatus} />
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-col items-start gap-1">
                      <PaymentStatusBadge status={order.paymentStatus} />
                      <span className="text-xs text-muted-ink">
                        {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-muted-ink">
                    {new Date(order.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedOrderId(order.id)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Inspect
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrderId(null)}
        title={selectedOrder ? `Order #${selectedOrder.orderNumber}` : ''}
        description={
          selectedOrder
            ? `Table ${selectedOrder.table.tableNumber} • Placed ${new Date(selectedOrder.createdAt).toLocaleString()}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {selectedOrder ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warm-border bg-muted-surface/50 p-3.5">
              <div className="flex items-center gap-2">
                <OrderStatusBadge status={selectedOrder.orderStatus} />
                <PaymentStatusBadge status={selectedOrder.paymentStatus} />
              </div>
              <span className="text-sm font-semibold text-charcoal">
                {PAYMENT_METHOD_LABELS[selectedOrder.paymentMethod]}
              </span>
            </div>

            <ul className="divide-y divide-warm-border rounded-xl border border-warm-border">
              {selectedOrder.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-3 p-3 text-sm">
                  <div>
                    <p className="font-medium text-charcoal">
                      {item.quantity}× {item.itemName}
                    </p>
                    <p className="text-xs text-muted-ink">
                      {formatCurrency(item.unitPrice, currency)} each
                    </p>
                    {item.specialInstructions ? (
                      <p className="mt-0.5 text-xs text-terracotta">
                        Note: {item.specialInstructions}
                      </p>
                    ) : null}
                  </div>
                  <span className="font-semibold text-charcoal">
                    {formatCurrency(item.totalPrice, currency)}
                  </span>
                </li>
              ))}
            </ul>

            {selectedOrder.specialInstructions ? (
              <p className="rounded-lg border border-warm-border bg-amber-soft/50 px-3 py-2 text-xs text-charcoal">
                <span className="font-semibold">Order Note:</span>{' '}
                {selectedOrder.specialInstructions}
              </p>
            ) : null}

            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-muted-ink">
                <span>Subtotal</span>
                <span>{formatCurrency(selectedOrder.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-muted-ink">
                <span>Tax</span>
                <span>{formatCurrency(selectedOrder.taxAmount, currency)}</span>
              </div>
              <div className="flex justify-between text-muted-ink">
                <span>Service Charge</span>
                <span>{formatCurrency(selectedOrder.serviceCharge, currency)}</span>
              </div>
              <div className="flex justify-between border-t border-warm-border pt-2 font-semibold text-charcoal">
                <span>Total</span>
                <span>{formatCurrency(selectedOrder.totalAmount, currency)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-warm-border pt-4">
              <div className="flex flex-wrap gap-2">
                {ALLOWED_ORDER_STATUS_TRANSITIONS[selectedOrder.orderStatus]
                  .filter((nextStatus) => canStaffAdvanceTo(staff?.role, nextStatus))
                  .map((nextStatus) => (
                    <Button
                      key={nextStatus}
                      size="sm"
                      isLoading={mutatingOrderId === selectedOrder.id}
                      onClick={() => void handleAdvanceStatus(selectedOrder.id, nextStatus)}
                    >
                      Mark {ORDER_STATUS_LABELS[nextStatus]}
                    </Button>
                  ))}

                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setPaymentModalOrder(selectedOrder)}
                >
                  Update Payment
                </Button>
              </div>

              {canStaffCancelOrder(staff?.role, selectedOrder.orderStatus) ? (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setCancelTargetOrder(selectedOrder)}
                >
                  Cancel Order
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      <PaymentVerifyModal
        order={paymentModalOrder}
        currency={currency}
        onClose={() => setPaymentModalOrder(null)}
        onUpdated={(updated) => setOrders((prev) => upsertOrdersDesc(prev, [updated]))}
      />

      <ConfirmDialog
        open={Boolean(cancelTargetOrder)}
        onClose={() => setCancelTargetOrder(null)}
        onConfirm={() => void handleConfirmCancel()}
        title={
          cancelTargetOrder ? `Cancel Order #${cancelTargetOrder.orderNumber}?` : 'Cancel Order'
        }
        message="This will mark the order as CANCELLED and notify the kitchen and customer immediately."
        confirmLabel="Cancel Order"
        isLoading={Boolean(cancelTargetOrder && mutatingOrderId === cancelTargetOrder.id)}
      />
    </div>
  );
}
