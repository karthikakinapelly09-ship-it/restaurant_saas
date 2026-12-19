import {
  ORDER_STATUS_LABELS,
  type OrderDetailDto,
  type OrderRealtimeEventPayload,
  OrderStatus,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  type SocketAckResponse,
} from '@restaurant-saas/shared';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { ErrorState, LoadingState } from '../components/ui/StateViews';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/ui/StatusBadge';
import { useCustomerQr, useToast } from '../contexts/contextStore';
import { ApiClientError } from '../services/apiClient';
import { fetchPublicOrderApi } from '../services/publicService';
import { createCustomerOrderSocket } from '../services/socketClient';
import { cn, formatCurrency } from '../utils/format';
import { getCustomerOrderSession } from '../utils/storage';
import { buildUpiDeepLink } from './upi';

const PREPARATION_STAGES: readonly OrderStatus[] = [
  OrderStatus.NEW,
  OrderStatus.ACCEPTED,
  OrderStatus.PREPARING,
  OrderStatus.READY,
  OrderStatus.SERVED,
];

export function CustomerOrderPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { menuData, loadByQrToken } = useCustomerQr();
  const { notify } = useToast();

  const session = useMemo(() => (orderId ? getCustomerOrderSession(orderId) : null), [orderId]);

  const [order, setOrder] = useState<OrderDetailDto | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(session));
  const [error, setError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const hasConnectedOnceRef = useRef(false);

  useEffect(() => {
    if (session && !menuData) {
      void loadByQrToken(session.qrToken);
    }
  }, [session, menuData, loadByQrToken]);

  const loadOrder = useCallback(async () => {
    if (!orderId || !session) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const fetchedOrder = await fetchPublicOrderApi(
        session.qrToken,
        orderId,
        session.customerOrderToken,
      );
      setOrder(fetchedOrder);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load order details. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }, [orderId, session]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  useEffect(() => {
    if (!orderId || !session) {
      return;
    }

    hasConnectedOnceRef.current = false;
    const socket = createCustomerOrderSocket({
      qrToken: session.qrToken,
      orderId,
      orderToken: session.customerOrderToken,
    });

    const handleRealtimeEvent = (payload: OrderRealtimeEventPayload) => {
      if (payload.order.id !== orderId) {
        return;
      }
      setOrder(payload.order);

      if (payload.event === SOCKET_EVENTS.PAYMENT_UPDATED) {
        notify({
          tone: 'info',
          title: `Order #${payload.order.orderNumber} payment updated`,
          message: `Payment status is now ${payload.order.paymentStatus}.`,
        });
      } else if (payload.event === SOCKET_EVENTS.ORDER_CANCELLED) {
        notify({
          tone: 'warning',
          title: `Order #${payload.order.orderNumber} cancelled`,
        });
      } else {
        notify({
          tone: 'info',
          title: `Order #${payload.order.orderNumber}`,
          message: `Status: ${ORDER_STATUS_LABELS[payload.order.orderStatus]}`,
        });
      }
    };

    const syncLatestOrder = () => {
      socket.emit(
        SOCKET_EVENTS.SYNC_ORDER,
        { orderId, orderToken: session.customerOrderToken },
        (ack: SocketAckResponse<{ order: OrderDetailDto; syncedAt: string }>) => {
          if (ack?.ok) {
            setOrder(ack.data.order);
          }
        },
      );
    };

    socket.on('connect', () => {
      setSocketConnected(true);
      if (hasConnectedOnceRef.current) {
        syncLatestOrder();
      } else {
        socket.emit(SOCKET_EVENTS.JOIN_ORDER_ROOM, {
          orderId,
          qrToken: session.qrToken,
          orderToken: session.customerOrderToken,
        });
      }
      hasConnectedOnceRef.current = true;
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    const events = [
      SOCKET_EVENTS.ORDER_ACCEPTED,
      SOCKET_EVENTS.ORDER_PREPARING,
      SOCKET_EVENTS.ORDER_READY,
      SOCKET_EVENTS.ORDER_SERVED,
      SOCKET_EVENTS.ORDER_CANCELLED,
      SOCKET_EVENTS.PAYMENT_UPDATED,
    ] as const;

    for (const eventName of events) {
      socket.on(eventName, handleRealtimeEvent);
    }

    return () => {
      for (const eventName of events) {
        socket.off(eventName, handleRealtimeEvent);
      }
      socket.disconnect();
    };
  }, [orderId, session, notify]);

  if (!orderId || !session) {
    return (
      <ErrorState
        title="Order access token unavailable"
        message="Customer order tracking requires an ephemeral access token created when placing an order on this device."
        action={
          <Link to="/">
            <Button variant="outline">Return Home</Button>
          </Link>
        }
      />
    );
  }

  if (loading) {
    return <LoadingState message="Loading live order status..." />;
  }

  if (error || !order) {
    return (
      <ErrorState
        title="Unable to load order"
        message={error ?? 'Order not found.'}
        onRetry={() => void loadOrder()}
        action={
          <Link to={`/menu/${encodeURIComponent(session.qrToken)}`}>
            <Button variant="outline">Back to Menu</Button>
          </Link>
        }
      />
    );
  }

  const currency = menuData?.restaurant.currency ?? 'INR';
  const currentStageIndex = PREPARATION_STAGES.indexOf(order.orderStatus);
  const upiId = menuData?.settings.upiId ?? null;
  const upiPayeeName = menuData?.settings.upiPayeeName ?? menuData?.restaurant.name ?? 'Restaurant';
  const showUpiPayBox =
    order.paymentMethod === PaymentMethod.UPI && order.paymentStatus === PaymentStatus.PENDING;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/menu/${encodeURIComponent(session.qrToken)}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-terracotta hover:text-terracotta-hover"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Menu
        </Link>

        <div className="flex items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium',
              socketConnected
                ? 'border-forest/30 bg-forest-soft text-forest'
                : 'border-amber-gold/30 bg-amber-soft text-amber-gold',
            )}
          >
            {socketConnected ? (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {socketConnected ? 'Live updates active' : 'Reconnecting...'}
          </span>

          <Button size="sm" variant="outline" onClick={() => void loadOrder()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      <section className="rounded-2xl border border-warm-border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-warm-border pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-terracotta">
              Table {order.table.tableNumber}
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-charcoal">
              Order #{order.orderNumber}
            </h1>
            <p className="mt-1 text-xs text-muted-ink">
              Placed at {new Date(order.createdAt).toLocaleTimeString()}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={order.orderStatus} />
            <PaymentStatusBadge status={order.paymentStatus} />
          </div>
        </div>

        <div className="mt-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-ink">
            Food Preparation Progress
          </h2>

          {order.orderStatus === OrderStatus.CANCELLED ? (
            <div className="mt-3 flex items-center gap-3 rounded-xl border border-crimson/30 bg-crimson-soft p-4 text-sm font-medium text-crimson">
              <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>This order has been cancelled.</span>
            </div>
          ) : (
            <ol className="mt-4 grid gap-2 sm:grid-cols-5">
              {PREPARATION_STAGES.map((stage, idx) => {
                const completed = currentStageIndex >= idx;
                const active = currentStageIndex === idx;
                return (
                  <li
                    key={stage}
                    className={cn(
                      'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold',
                      active
                        ? 'border-terracotta bg-terracotta-soft text-terracotta'
                        : completed
                          ? 'border-forest/30 bg-forest-soft text-forest'
                          : 'border-warm-border bg-muted-surface/50 text-muted-ink',
                    )}
                  >
                    <CheckCircle2
                      className={cn('h-4 w-4 shrink-0', !completed && 'opacity-35')}
                      aria-hidden="true"
                    />
                    <span>{ORDER_STATUS_LABELS[stage]}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-warm-border bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-charcoal">Payment Status</h2>
            <p className="mt-0.5 text-xs text-muted-ink">
              Method: {PAYMENT_METHOD_LABELS[order.paymentMethod]} (tracked independently from
              kitchen preparation)
            </p>
          </div>
          <PaymentStatusBadge status={order.paymentStatus} />
        </div>

        {showUpiPayBox ? (
          <div className="mt-4 space-y-3 rounded-xl border border-amber-gold/35 bg-amber-soft/60 p-4">
            <p className="text-sm font-semibold text-charcoal">Payment Verification Pending</p>
            <p className="text-xs leading-relaxed text-charcoal/85">
              Use the UPI button below to open your UPI app with the exact order amount. Returning
              from your UPI app does not automatically mark payment complete — our staff will
              confirm receipt manually.
            </p>
            {upiId ? (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs text-charcoal">
                  <p>
                    <span className="font-semibold">UPI ID:</span> {upiId}
                  </p>
                  <p>
                    <span className="font-semibold">Payee:</span> {upiPayeeName}
                  </p>
                </div>
                <a
                  href={buildUpiDeepLink({
                    upiId,
                    payeeName: upiPayeeName,
                    amount: order.totalAmount,
                    currency,
                    orderNumber: order.orderNumber,
                    orderId: order.id,
                  })}
                  className="inline-flex items-center gap-2 rounded-lg bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:bg-terracotta-hover"
                >
                  Pay {formatCurrency(order.totalAmount, currency)} via UPI
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            ) : (
              <p className="text-xs font-medium text-muted-ink">
                Please request the UPI scanner at the counter or table to complete payment.
              </p>
            )}
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-warm-border bg-card p-6">
        <h2 className="text-base font-semibold text-charcoal">Ordered Items</h2>

        <ul className="mt-4 divide-y divide-warm-border">
          {order.items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-4 py-3 text-sm">
              <div>
                <p className="font-medium text-charcoal">
                  {item.quantity} × {item.itemName}
                </p>
                <p className="text-xs text-muted-ink">
                  {formatCurrency(item.unitPrice, currency)} each
                </p>
                {item.specialInstructions ? (
                  <p className="mt-1 text-xs text-terracotta">Note: {item.specialInstructions}</p>
                ) : null}
              </div>
              <span className="font-semibold text-charcoal">
                {formatCurrency(item.totalPrice, currency)}
              </span>
            </li>
          ))}
        </ul>

        {order.specialInstructions ? (
          <p className="mt-3 rounded-lg border border-warm-border bg-muted-surface/50 px-3 py-2 text-xs text-charcoal">
            <span className="font-semibold">Order Note:</span> {order.specialInstructions}
          </p>
        ) : null}

        <div className="mt-4 space-y-1.5 border-t border-warm-border pt-4 text-sm">
          <div className="flex justify-between text-muted-ink">
            <span>Subtotal</span>
            <span>{formatCurrency(order.subtotal, currency)}</span>
          </div>
          <div className="flex justify-between text-muted-ink">
            <span>Tax</span>
            <span>{formatCurrency(order.taxAmount, currency)}</span>
          </div>
          {Number.parseFloat(order.serviceCharge) > 0 ? (
            <div className="flex justify-between text-muted-ink">
              <span>Service Charge</span>
              <span>{formatCurrency(order.serviceCharge, currency)}</span>
            </div>
          ) : null}
          <div className="flex justify-between pt-2 text-base font-semibold text-charcoal">
            <span>Total Amount</span>
            <span>{formatCurrency(order.totalAmount, currency)}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
