import {
  ORDER_STATUS_LABELS,
  OrderStatus,
  PAYMENT_STATUS_LABELS,
  PaymentStatus,
  STAFF_ROLE_LABELS,
  StaffRole,
  WAITER_REQUEST_STATUS_LABELS,
  WaiterRequestStatus,
} from '@restaurant-saas/shared';
import { cn } from '../../utils/format';

type BadgeTone = 'neutral' | 'terracotta' | 'amber' | 'forest' | 'crimson';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'border-warm-border bg-muted-surface text-charcoal',
  terracotta: 'border-terracotta/30 bg-terracotta-soft text-terracotta',
  amber: 'border-amber-gold/30 bg-amber-soft text-amber-gold',
  forest: 'border-forest/30 bg-forest-soft text-forest',
  crimson: 'border-crimson/30 bg-crimson-soft text-crimson',
};

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  className?: string;
}

export function StatusBadge({ label, tone = 'neutral', className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {label}
    </span>
  );
}

const ORDER_TONES: Record<OrderStatus, BadgeTone> = {
  [OrderStatus.NEW]: 'terracotta',
  [OrderStatus.ACCEPTED]: 'amber',
  [OrderStatus.PREPARING]: 'amber',
  [OrderStatus.READY]: 'forest',
  [OrderStatus.SERVED]: 'neutral',
  [OrderStatus.CANCELLED]: 'crimson',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <StatusBadge label={ORDER_STATUS_LABELS[status]} tone={ORDER_TONES[status]} />;
}

const PAYMENT_TONES: Record<PaymentStatus, BadgeTone> = {
  [PaymentStatus.PENDING]: 'amber',
  [PaymentStatus.PAID]: 'forest',
  [PaymentStatus.FAILED]: 'crimson',
  [PaymentStatus.REFUNDED]: 'neutral',
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <StatusBadge label={PAYMENT_STATUS_LABELS[status]} tone={PAYMENT_TONES[status]} />;
}

export function StaffRoleBadge({ role }: { role: StaffRole }) {
  return <StatusBadge label={STAFF_ROLE_LABELS[role]} tone="neutral" />;
}

const WAITER_REQUEST_TONES: Record<WaiterRequestStatus, BadgeTone> = {
  [WaiterRequestStatus.PENDING]: 'terracotta',
  [WaiterRequestStatus.ACKNOWLEDGED]: 'amber',
  [WaiterRequestStatus.RESOLVED]: 'forest',
};

export function WaiterRequestStatusBadge({ status }: { status: WaiterRequestStatus }) {
  return (
    <StatusBadge label={WAITER_REQUEST_STATUS_LABELS[status]} tone={WAITER_REQUEST_TONES[status]} />
  );
}
