import type { MenuItemDto } from '@restaurant-saas/shared';
import { Clock, Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../components/ui/Button';
import { Textarea } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { formatCurrency } from '../utils/format';

interface ItemDetailModalProps {
  item: MenuItemDto | null;
  currency: string;
  initialQuantity: number;
  initialInstructions: string;
  onClose: () => void;
  onSave: (item: MenuItemDto, quantity: number, specialInstructions: string) => void;
}

export function ItemDetailModal({
  item,
  currency,
  initialQuantity,
  initialInstructions,
  onClose,
  onSave,
}: ItemDetailModalProps) {
  const [quantity, setQuantity] = useState(initialQuantity > 0 ? initialQuantity : 1);
  const [instructions, setInstructions] = useState(initialInstructions);

  useEffect(() => {
    if (item) {
      setQuantity(initialQuantity > 0 ? initialQuantity : 1);
      setInstructions(initialInstructions);
    }
  }, [item, initialQuantity, initialInstructions]);

  if (!item) {
    return null;
  }

  const lineTotal = (Number.parseFloat(item.price) * quantity).toFixed(2);

  return (
    <Modal open={Boolean(item)} onClose={onClose} title={item.name} maxWidthClass="max-w-md">
      <div className="space-y-4">
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt={item.name}
            className="h-44 w-full rounded-xl border border-warm-border object-cover"
          />
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StatusBadge
              label={item.isVegetarian ? 'Veg' : 'Non-Veg'}
              tone={item.isVegetarian ? 'forest' : 'crimson'}
            />
            {item.preparationTimeMinutes !== null ? (
              <span className="inline-flex items-center gap-1 text-xs text-muted-ink">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {item.preparationTimeMinutes} min
              </span>
            ) : null}
          </div>
          <span className="text-base font-semibold text-charcoal">
            {formatCurrency(item.price, currency)}
          </span>
        </div>

        {item.description ? (
          <p className="text-sm leading-relaxed text-muted-ink">{item.description}</p>
        ) : null}

        {!item.isAvailable ? (
          <p className="rounded-lg border border-crimson/30 bg-crimson-soft px-3 py-2 text-xs font-medium text-crimson">
            This item is currently unavailable.
          </p>
        ) : (
          <>
            <Textarea
              label="Special Instructions (optional)"
              placeholder="e.g. Less spicy, no onions, extra lemon"
              maxLength={500}
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />

            <div className="flex items-center justify-between gap-4 pt-2">
              <div className="inline-flex items-center gap-2 rounded-lg border border-warm-border bg-muted-surface/50 p-1">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="rounded-md p-1.5 text-charcoal hover:bg-card"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-7 text-center text-sm font-semibold">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                  aria-label="Increase quantity"
                  className="rounded-md p-1.5 text-charcoal hover:bg-card"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <Button
                className="flex-1"
                onClick={() => {
                  onSave(item, quantity, instructions.trim());
                  onClose();
                }}
              >
                {initialQuantity > 0 ? 'Update Item' : 'Add to Cart'} •{' '}
                {formatCurrency(lineTotal, currency)}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
