import {
  ALLOWED_PAYMENT_STATUS_TRANSITIONS,
  type OrderDetailDto,
  OrderStatus,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  type PaymentAuditLogDto,
  PaymentStatus,
  STAFF_ROLE_LABELS,
  StaffRole,
} from '@restaurant-saas/shared';
import { AlertTriangle, History } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/ui/StatusBadge';
import { useAuth, useToast } from '../contexts/contextStore';
import { ApiClientError } from '../services/apiClient';
import { getOrderPaymentAuditApi, updateOrderPaymentApi } from '../services/ordersService';
import { cn, formatCurrency } from '../utils/format';

interface PaymentVerifyModalProps {
  order: OrderDetailDto | null;
  currency: string;
  onClose: () => void;
  onUpdated: (updated: OrderDetailDto) => void;
}

export function PaymentVerifyModal({
  order,
  currency,
  onClose,
  onUpdated,
}: PaymentVerifyModalProps) {
  const { staff } = useAuth();
  const { notify } = useToast();

  const canRefund = staff?.role === StaffRole.OWNER || staff?.role === StaffRole.ADMIN;

  const allowedTargets = useMemo(() => {
    if (!order) {
      return [];
    }
    let baseAllowed = [...ALLOWED_PAYMENT_STATUS_TRANSITIONS[order.paymentStatus]];
    if (order.orderStatus === OrderStatus.CANCELLED) {
      baseAllowed = baseAllowed.filter((status) => status !== PaymentStatus.PAID);
    }
    if (!canRefund) {
      baseAllowed = baseAllowed.filter((status) => status !== PaymentStatus.REFUNDED);
    }
    return baseAllowed;
  }, [order, canRefund]);

  const [targetStatus, setTargetStatus] = useState<PaymentStatus | null>(null);
  const [transactionReference, setTransactionReference] = useState('');
  const [refundReference, setRefundReference] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<PaymentAuditLogDto[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  useEffect(() => {
    if (!order) {
      return;
    }

    const latestPayment = order.payments[0];
    setTargetStatus(allowedTargets[0] ?? null);
    setTransactionReference(latestPayment?.transactionReference ?? '');
    setRefundReference(latestPayment?.refundReference ?? '');
    setRefundReason(latestPayment?.refundReason ?? '');
    setNote('');
    setError(null);

    const controller = new AbortController();
    setAuditLoading(true);
    getOrderPaymentAuditApi(order.id, controller.signal)
      .then((logs) => {
        if (!controller.signal.aborted) {
          setAuditLogs(logs);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setAuditLogs([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setAuditLoading(false);
        }
      });

    return () => controller.abort();
  }, [order, allowedTargets]);

  if (!order) {
    return null;
  }

  const latestPayment = order.payments[0];
  const isRefundTarget = targetStatus === PaymentStatus.REFUNDED;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order || !targetStatus) {
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const updated = await updateOrderPaymentApi(order.id, targetStatus, {
        ...(isRefundTarget
          ? {
              refundReference: refundReference.trim() || null,
              refundReason: refundReason.trim() || null,
            }
          : {
              transactionReference: transactionReference.trim() || null,
              note: note.trim() || null,
            }),
      });
      notify({
        tone: 'success',
        title: `Order #${updated.orderNumber} payment updated`,
        message: `Status set to ${PAYMENT_STATUS_LABELS[updated.paymentStatus]}.`,
      });
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update payment status.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title={`Update Payment — Order #${order.orderNumber}`}
      description={`Table ${order.table.tableNumber} • ${PAYMENT_METHOD_LABELS[order.paymentMethod]}`}
      maxWidthClass="max-w-lg"
    >
      <div className="max-h-[75vh] space-y-5 overflow-y-auto pr-1">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-warm-border bg-muted-surface/50 p-3.5 text-sm">
            <div>
              <p className="text-xs text-muted-ink">Order Total</p>
              <p className="text-lg font-semibold text-charcoal">
                {formatCurrency(order.totalAmount, currency)}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <OrderStatusBadge status={order.orderStatus} />
              <PaymentStatusBadge status={order.paymentStatus} />
            </div>
          </div>

          {latestPayment?.verifiedAt || latestPayment?.refundedAt ? (
            <div className="space-y-1.5 rounded-xl border border-warm-border bg-cream/60 p-3 text-xs text-muted-ink">
              {latestPayment.verifiedAt ? (
                <p>
                  <span className="font-semibold text-charcoal">Original Verification:</span>{' '}
                  {new Date(latestPayment.verifiedAt).toLocaleString()}
                  {latestPayment.transactionReference
                    ? ` • Ref: ${latestPayment.transactionReference}`
                    : ''}
                </p>
              ) : null}
              {latestPayment.refundedAt ? (
                <p>
                  <span className="font-semibold text-charcoal">Manual Refund Recorded:</span>{' '}
                  {new Date(latestPayment.refundedAt).toLocaleString()}
                  {latestPayment.refundReference
                    ? ` • Refund Ref: ${latestPayment.refundReference}`
                    : ''}
                  {latestPayment.refundReason ? ` • Reason: ${latestPayment.refundReason}` : ''}
                </p>
              ) : null}
            </div>
          ) : null}

          {allowedTargets.length === 0 ? (
            <p className="rounded-xl border border-warm-border bg-muted-surface/60 p-3.5 text-sm text-muted-ink">
              {order.paymentStatus === PaymentStatus.PAID && !canRefund
                ? 'Recording refunds requires an Owner or Admin account.'
                : `No further payment transitions are permitted from ${PAYMENT_STATUS_LABELS[order.paymentStatus]}${
                    order.orderStatus === OrderStatus.CANCELLED ? ' on a cancelled order' : ''
                  }.`}
            </p>
          ) : (
            <>
              <div className="space-y-2">
                <p className="text-sm font-medium text-charcoal">New Payment Status</p>
                <div className="flex flex-wrap gap-2">
                  {allowedTargets.map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setTargetStatus(status)}
                      className={cn(
                        'cursor-pointer rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors',
                        targetStatus === status
                          ? 'border-terracotta bg-terracotta text-white'
                          : 'border-warm-border bg-card text-charcoal hover:bg-muted-surface',
                      )}
                    >
                      {PAYMENT_STATUS_LABELS[status]}
                    </button>
                  ))}
                </div>
              </div>

              {isRefundTarget ? (
                <div className="space-y-3 rounded-xl border border-amber-gold/35 bg-amber-soft/50 p-3.5">
                  <div className="flex items-start gap-2.5 text-xs text-charcoal">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-gold"
                      aria-hidden="true"
                    />
                    <p>
                      <span className="font-semibold">Manual Refund Record Only:</span> Marking an
                      order Refunded updates bookkeeping and audit logs after you process a manual
                      cash/UPI refund. No bank or gateway transfer is executed automatically.
                    </p>
                  </div>

                  <Input
                    label="Refund Reference (optional)"
                    placeholder="e.g. Refund UTR or cash voucher #"
                    maxLength={160}
                    value={refundReference}
                    onChange={(e) => setRefundReference(e.target.value)}
                  />
                  <Textarea
                    label="Refund Reason (optional)"
                    rows={2}
                    maxLength={500}
                    placeholder="e.g. Item out of stock after UPI payment"
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                  />
                </div>
              ) : (
                <>
                  <Input
                    label="Transaction / Receipt Reference (optional)"
                    placeholder="e.g. UPI UTR or counter receipt #"
                    maxLength={160}
                    value={transactionReference}
                    onChange={(e) => setTransactionReference(e.target.value)}
                  />
                  <Input
                    label="Verification Note (optional)"
                    placeholder="Optional note for audit trail"
                    maxLength={500}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </>
              )}
            </>
          )}

          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-crimson/30 bg-crimson-soft px-3.5 py-2.5 text-xs font-medium text-crimson"
            >
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-3 pt-1">
            <Button variant="outline" onClick={onClose} disabled={submitting}>
              Close
            </Button>
            {allowedTargets.length > 0 ? (
              <Button type="submit" isLoading={submitting} disabled={!targetStatus}>
                {isRefundTarget ? 'Record Manual Refund' : 'Save Payment Status'}
              </Button>
            ) : null}
          </div>
        </form>

        <section className="border-t border-warm-border pt-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-ink">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Payment Audit Trail</span>
          </div>

          {auditLoading ? (
            <p className="mt-2 text-xs text-muted-ink">Loading audit history...</p>
          ) : auditLogs.length === 0 ? (
            <p className="mt-2 text-xs text-muted-ink">No payment audit events recorded yet.</p>
          ) : (
            <ul className="mt-2.5 space-y-2">
              {auditLogs.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-lg border border-warm-border bg-muted-surface/40 px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-charcoal">
                      {entry.previousStatus ?? 'NONE'} → {entry.attemptedStatus}{' '}
                      <span className={entry.succeeded ? 'text-forest' : 'text-crimson'}>
                        ({entry.succeeded ? 'Recorded' : 'Rejected'})
                      </span>
                    </span>
                    <span className="text-muted-ink">
                      {new Date(entry.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-0.5 text-muted-ink">
                    {entry.performedByName ?? 'Staff'}{' '}
                    {entry.performedByRole ? `(${STAFF_ROLE_LABELS[entry.performedByRole]})` : ''}
                    {entry.transactionReference ? ` • Txn: ${entry.transactionReference}` : ''}
                    {entry.refundReference ? ` • Refund Ref: ${entry.refundReference}` : ''}
                  </p>
                  {entry.failureReason ? (
                    <p className="mt-0.5 text-crimson">{entry.failureReason}</p>
                  ) : null}
                  {entry.note ? <p className="mt-0.5 text-charcoal">{entry.note}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}
