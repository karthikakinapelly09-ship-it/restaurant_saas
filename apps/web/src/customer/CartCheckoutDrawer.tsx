import {
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  type PublicRestaurantSettingsDto,
} from '@restaurant-saas/shared';
import { Banknote, Minus, Plus, Smartphone, Store, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '../components/ui/Button';
import { Textarea } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { cn, formatCurrency } from '../utils/format';
import type { CartItem } from './types';

interface CartCheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  currency: string;
  settings: PublicRestaurantSettingsDto;
  selectedPaymentMethod: PaymentMethod | null;
  onSelectPaymentMethod: (method: PaymentMethod) => void;
  orderInstructions: string;
  onChangeOrderInstructions: (value: string) => void;
  onUpdateQuantity: (menuItemId: string, quantity: number) => void;
  onSubmitOrder: () => void;
  submitting: boolean;
  submitError: string | null;
}

const PAYMENT_OPTIONS: Array<{
  method: PaymentMethod;
  description: string;
  icon: typeof Store;
  isEnabled: (s: PublicRestaurantSettingsDto) => boolean;
}> = [
  {
    method: PaymentMethod.PAY_AT_COUNTER,
    description: 'Settle your bill directly at the restaurant counter.',
    icon: Store,
    isEnabled: (s) => s.allowPayAtCounter,
  },
  {
    method: PaymentMethod.CASH_AT_TABLE,
    description: 'Pay in cash at your table when your order is served.',
    icon: Banknote,
    isEnabled: (s) => s.allowCashAtTable,
  },
  {
    method: PaymentMethod.UPI,
    description: 'Pay via UPI app deep link. Staff will verify receipt manually.',
    icon: Smartphone,
    isEnabled: (s) => s.allowUpi,
  },
];

export function CartCheckoutDrawer({
  open,
  onClose,
  cartItems,
  currency,
  settings,
  selectedPaymentMethod,
  onSelectPaymentMethod,
  orderInstructions,
  onChangeOrderInstructions,
  onUpdateQuantity,
  onSubmitOrder,
  submitting,
  submitError,
}: CartCheckoutDrawerProps) {
  const enabledPaymentOptions = useMemo(
    () => PAYMENT_OPTIONS.filter((opt) => opt.isEnabled(settings)),
    [settings],
  );

  const estimates = useMemo(() => {
    const roundHalfUpCents = (cents: number): number => Math.round(cents + Number.EPSILON);

    const subtotalCents = cartItems.reduce((sum, entry) => {
      const unitCents = roundHalfUpCents(Number.parseFloat(entry.menuItem.price) * 100);
      return sum + unitCents * entry.quantity;
    }, 0);

    const taxPct =
      settings.taxEnabled && settings.taxPercentage ? Number.parseFloat(settings.taxPercentage) : 0;
    const servicePct =
      settings.serviceChargeEnabled && settings.serviceChargePercentage
        ? Number.parseFloat(settings.serviceChargePercentage)
        : 0;

    const taxCents = roundHalfUpCents((subtotalCents * taxPct) / 100);
    const serviceCents = roundHalfUpCents((subtotalCents * servicePct) / 100);
    const totalCents = subtotalCents + taxCents + serviceCents;

    return {
      subtotal: (subtotalCents / 100).toFixed(2),
      taxAmount: (taxCents / 100).toFixed(2),
      serviceCharge: (serviceCents / 100).toFixed(2),
      total: (totalCents / 100).toFixed(2),
    };
  }, [cartItems, settings]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Your Order Cart"
      description="Review items and choose a payment option enabled by this restaurant."
      maxWidthClass="max-w-xl"
    >
      {cartItems.length === 0 ? (
        <div className="py-8 text-center">
          <p className="text-sm text-muted-ink">Your cart is currently empty.</p>
          <Button variant="outline" className="mt-4" onClick={onClose}>
            Browse Menu
          </Button>
        </div>
      ) : (
        <div className="max-h-[75vh] space-y-5 overflow-y-auto pr-1">
          <ul className="divide-y divide-warm-border rounded-xl border border-warm-border bg-cream/60">
            {cartItems.map(({ menuItem, quantity, specialInstructions }) => {
              const lineTotal = (Number.parseFloat(menuItem.price) * quantity).toFixed(2);
              return (
                <li key={menuItem.id} className="flex items-start justify-between gap-3 p-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-charcoal">{menuItem.name}</p>
                    <p className="text-xs text-muted-ink">
                      {formatCurrency(menuItem.price, currency)} each
                    </p>
                    {specialInstructions ? (
                      <p className="mt-1 text-xs text-terracotta">Note: {specialInstructions}</p>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="inline-flex items-center gap-1 rounded-lg border border-warm-border bg-card p-0.5">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(menuItem.id, quantity - 1)}
                        aria-label={
                          quantity === 1
                            ? `Remove ${menuItem.name}`
                            : `Decrease ${menuItem.name} quantity`
                        }
                        className="rounded p-1 text-charcoal hover:bg-muted-surface"
                      >
                        {quantity === 1 ? (
                          <Trash2 className="h-3.5 w-3.5 text-crimson" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <span className="w-6 text-center text-xs font-semibold">{quantity}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(menuItem.id, quantity + 1)}
                        aria-label={`Increase ${menuItem.name} quantity`}
                        className="rounded p-1 text-charcoal hover:bg-muted-surface"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="w-20 text-right text-sm font-semibold text-charcoal">
                      {formatCurrency(lineTotal, currency)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>

          <Textarea
            label="Kitchen / Order Notes (optional)"
            placeholder="Allergies, table preferences, or serving notes"
            maxLength={1000}
            rows={2}
            value={orderInstructions}
            onChange={(e) => onChangeOrderInstructions(e.target.value)}
          />

          <div className="space-y-2 rounded-xl border border-warm-border bg-muted-surface/50 p-4 text-sm">
            <div className="flex justify-between text-muted-ink">
              <span>Estimated Subtotal</span>
              <span>{formatCurrency(estimates.subtotal, currency)}</span>
            </div>
            {settings.taxEnabled && settings.taxPercentage ? (
              <div className="flex justify-between text-muted-ink">
                <span>Estimated Tax ({settings.taxPercentage}%)</span>
                <span>{formatCurrency(estimates.taxAmount, currency)}</span>
              </div>
            ) : null}
            {settings.serviceChargeEnabled && settings.serviceChargePercentage ? (
              <div className="flex justify-between text-muted-ink">
                <span>Estimated Service Charge ({settings.serviceChargePercentage}%)</span>
                <span>{formatCurrency(estimates.serviceCharge, currency)}</span>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-warm-border pt-2 text-base font-semibold text-charcoal">
              <span>Estimated Total</span>
              <span>{formatCurrency(estimates.total, currency)}</span>
            </div>
            <p className="text-xs text-muted-ink">
              Final item prices, taxes, and totals are calculated authoritatively on the server.
            </p>
          </div>

          <div className="space-y-2.5">
            <p className="text-sm font-semibold text-charcoal">Select Payment Method</p>
            {enabledPaymentOptions.length === 0 ? (
              <p className="rounded-xl border border-crimson/30 bg-crimson-soft p-3 text-xs font-medium text-crimson">
                This restaurant has not enabled any payment methods yet. Please ask restaurant
                staff.
              </p>
            ) : (
              <div className="space-y-2">
                {enabledPaymentOptions.map(({ method, description, icon: Icon }) => {
                  const selected = selectedPaymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => onSelectPaymentMethod(method)}
                      className={cn(
                        'flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-colors',
                        selected
                          ? 'border-terracotta bg-terracotta-soft/50'
                          : 'border-warm-border bg-card hover:bg-muted-surface/40',
                      )}
                    >
                      <div
                        className={cn(
                          'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                          selected ? 'bg-terracotta text-white' : 'bg-muted-surface text-charcoal',
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-charcoal">
                          {PAYMENT_METHOD_LABELS[method]}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-ink">{description}</p>
                        {method === PaymentMethod.UPI && selected && settings.upiId ? (
                          <p className="mt-1.5 text-xs font-medium text-terracotta">
                            UPI ID: {settings.upiId}
                            {settings.upiPayeeName ? ` (${settings.upiPayeeName})` : ''}
                          </p>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {submitError ? (
            <div
              role="alert"
              className="rounded-xl border border-crimson/30 bg-crimson-soft px-4 py-3 text-sm font-medium text-crimson"
            >
              {submitError}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-3 pt-1">
            <Button variant="outline" onClick={onClose} disabled={submitting}>
              Continue Browsing
            </Button>
            <Button
              onClick={onSubmitOrder}
              isLoading={submitting}
              disabled={!selectedPaymentMethod || enabledPaymentOptions.length === 0}
            >
              Place Order • {formatCurrency(estimates.total, currency)}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
