import { type MenuItemDto, PaymentMethod } from '@restaurant-saas/shared';
import { Clock, MapPin, Minus, Phone, Plus, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useCustomerQr, useToast } from '../contexts/contextStore';
import { ApiClientError } from '../services/apiClient';
import { createPublicOrderApi } from '../services/publicService';
import { cn, formatCurrency } from '../utils/format';
import { saveCustomerOrderSession } from '../utils/storage';
import { CartCheckoutDrawer } from './CartCheckoutDrawer';
import { ItemDetailModal } from './ItemDetailModal';
import type { CartItem } from './types';

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function CustomerMenuPage() {
  const { qrToken, restaurantSlug } = useParams<{
    qrToken: string;
    restaurantSlug?: string;
  }>();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { menuData, loading, error, loadByQrToken } = useCustomerQr();

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [cart, setCart] = useState<Record<string, CartItem>>({});
  const [activeItem, setActiveItem] = useState<MenuItemDto | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethod | null>(null);
  const [orderInstructions, setOrderInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (qrToken) {
      void loadByQrToken(qrToken, restaurantSlug);
    }
  }, [qrToken, restaurantSlug, loadByQrToken]);

  // Default to the first enabled payment method configured by this restaurant
  useEffect(() => {
    if (!menuData) {
      return;
    }
    const s = menuData.settings;
    if (selectedPaymentMethod) {
      const stillEnabled =
        (selectedPaymentMethod === PaymentMethod.PAY_AT_COUNTER && s.allowPayAtCounter) ||
        (selectedPaymentMethod === PaymentMethod.CASH_AT_TABLE && s.allowCashAtTable) ||
        (selectedPaymentMethod === PaymentMethod.UPI && s.allowUpi);
      if (stillEnabled) {
        return;
      }
    }
    if (s.allowPayAtCounter) {
      setSelectedPaymentMethod(PaymentMethod.PAY_AT_COUNTER);
    } else if (s.allowCashAtTable) {
      setSelectedPaymentMethod(PaymentMethod.CASH_AT_TABLE);
    } else if (s.allowUpi) {
      setSelectedPaymentMethod(PaymentMethod.UPI);
    } else {
      setSelectedPaymentMethod(null);
    }
  }, [menuData, selectedPaymentMethod]);

  // Reset pending idempotency key whenever cart/checkout inputs change
  const resetIdempotency = () => {
    idempotencyKeyRef.current = null;
    setSubmitError(null);
  };

  const cartItems = useMemo(() => Object.values(cart), [cart]);

  const cartSummary = useMemo(() => {
    let count = 0;
    let estimatedSubtotal = 0;
    for (const item of cartItems) {
      count += item.quantity;
      estimatedSubtotal += Number.parseFloat(item.menuItem.price) * item.quantity;
    }
    return {
      count,
      estimatedSubtotal: estimatedSubtotal.toFixed(2),
    };
  }, [cartItems]);

  const visibleCategories = useMemo(() => {
    if (!menuData) {
      return [];
    }
    if (selectedCategoryId === 'ALL') {
      return menuData.categories;
    }
    return menuData.categories.filter((cat) => cat.id === selectedCategoryId);
  }, [menuData, selectedCategoryId]);

  const handleSaveCartItem = (item: MenuItemDto, quantity: number, specialInstructions: string) => {
    resetIdempotency();
    setCart((prev) => {
      if (quantity <= 0) {
        const next = { ...prev };
        delete next[item.id];
        return next;
      }
      return {
        ...prev,
        [item.id]: {
          menuItem: item,
          quantity,
          specialInstructions,
        },
      };
    });
  };

  const handleUpdateQuantity = (menuItemId: string, nextQuantity: number) => {
    resetIdempotency();
    setCart((prev) => {
      const existing = prev[menuItemId];
      if (!existing) {
        return prev;
      }
      if (nextQuantity <= 0) {
        const next = { ...prev };
        delete next[menuItemId];
        return next;
      }
      return {
        ...prev,
        [menuItemId]: {
          ...existing,
          quantity: nextQuantity,
        },
      };
    });
  };

  const handleSubmitOrder = async () => {
    if (!qrToken || !selectedPaymentMethod || cartItems.length === 0 || submitting) {
      return;
    }

    setSubmitError(null);
    setSubmitting(true);

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey();
    }

    try {
      const result = await createPublicOrderApi(
        qrToken,
        {
          paymentMethod: selectedPaymentMethod,
          specialInstructions: orderInstructions.trim() || null,
          items: cartItems.map((entry) => ({
            menuItemId: entry.menuItem.id,
            quantity: entry.quantity,
            specialInstructions: entry.specialInstructions || null,
          })),
        },
        idempotencyKeyRef.current,
      );

      saveCustomerOrderSession(result.order.id, qrToken, result.customerOrderToken);

      notify({
        tone: 'success',
        title: result.deduplicated ? 'Order already received' : 'Order placed',
        message: `Order #${result.order.orderNumber} sent to kitchen.`,
      });

      setCart({});
      setOrderInstructions('');
      idempotencyKeyRef.current = null;
      setCartOpen(false);
      navigate(`/order/${result.order.id}`);
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not submit your order. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!qrToken) {
    return (
      <ErrorState
        title="Missing QR token"
        message="Please scan a valid restaurant table QR code to open the digital menu."
        action={
          <Link to="/">
            <Button variant="outline">Back to Home</Button>
          </Link>
        }
      />
    );
  }

  if (loading) {
    return <LoadingState message="Loading restaurant menu..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Unable to open table menu"
        message={error}
        onRetry={() => void loadByQrToken(qrToken, restaurantSlug, true)}
        action={
          <Link to="/">
            <Button variant="outline">Back to Home</Button>
          </Link>
        }
      />
    );
  }

  if (!menuData) {
    return (
      <EmptyState
        title="Menu unavailable"
        description="Please scan a valid restaurant table QR code."
      />
    );
  }

  const { restaurant, table, settings, categories } = menuData;
  const hasAnyMenuItems = categories.some((category) => category.items.length > 0);

  return (
    <div className="space-y-6 pb-24">
      <section className="rounded-2xl border border-warm-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            {restaurant.logoUrl ? (
              <img
                src={restaurant.logoUrl}
                alt={restaurant.name}
                className="h-14 w-14 shrink-0 rounded-xl border border-warm-border object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-terracotta-soft text-terracotta">
                <UtensilsCrossed className="h-6 w-6" aria-hidden="true" />
              </div>
            )}
            <div>
              <h1 className="text-2xl font-semibold text-charcoal">{restaurant.name}</h1>
              {restaurant.description ? (
                <p className="mt-1 text-sm leading-relaxed text-muted-ink">
                  {restaurant.description}
                </p>
              ) : null}
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-ink">
                {restaurant.address ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {restaurant.address}
                  </span>
                ) : null}
                {restaurant.phone ? (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    {restaurant.phone}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-warm-border bg-muted-surface/60 px-3.5 py-2 text-right">
            <p className="text-xs font-medium text-muted-ink">Dining Table</p>
            <p className="text-sm font-semibold text-charcoal">
              Table {table.tableNumber} • {table.capacity} seats
            </p>
          </div>
        </div>
      </section>

      {!hasAnyMenuItems ? (
        <EmptyState
          title="Menu is currently empty"
          description={`${restaurant.name} has not published any available dishes yet. Please check with restaurant staff.`}
        />
      ) : (
        <>
          <nav aria-label="Menu Categories" className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('ALL')}
              className={cn(
                'shrink-0 cursor-pointer rounded-full border px-4 py-1.5 text-sm font-medium transition-colors',
                selectedCategoryId === 'ALL'
                  ? 'border-terracotta bg-terracotta text-white'
                  : 'border-warm-border bg-card text-charcoal hover:bg-muted-surface',
              )}
            >
              All Categories
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => setSelectedCategoryId(category.id)}
                className={cn(
                  'shrink-0 cursor-pointer rounded-full border px-4 py-1.5 text-sm font-medium transition-colors',
                  selectedCategoryId === category.id
                    ? 'border-terracotta bg-terracotta text-white'
                    : 'border-warm-border bg-card text-charcoal hover:bg-muted-surface',
                )}
              >
                {category.name}
              </button>
            ))}
          </nav>

          <div className="space-y-8">
            {visibleCategories.map((category) => (
              <section key={category.id} className="space-y-3">
                <div>
                  <h2 className="text-lg font-semibold text-charcoal">{category.name}</h2>
                  {category.description ? (
                    <p className="text-xs text-muted-ink">{category.description}</p>
                  ) : null}
                </div>

                {category.items.length === 0 ? (
                  <p className="rounded-xl border border-warm-border bg-card px-4 py-3 text-sm text-muted-ink">
                    No items currently available in this category.
                  </p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {category.items.map((item) => {
                      const inCart = cart[item.id];
                      return (
                        <article
                          key={item.id}
                          className="flex flex-col justify-between rounded-2xl border border-warm-border bg-card p-4 transition-colors hover:border-terracotta/50"
                        >
                          <div className="flex gap-3.5">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <StatusBadge
                                  label={item.isVegetarian ? 'Veg' : 'Non-Veg'}
                                  tone={item.isVegetarian ? 'forest' : 'crimson'}
                                />
                                {!item.isAvailable ? (
                                  <StatusBadge label="Unavailable" tone="neutral" />
                                ) : null}
                                {item.preparationTimeMinutes !== null ? (
                                  <span className="inline-flex items-center gap-1 text-xs text-muted-ink">
                                    <Clock className="h-3 w-3" aria-hidden="true" />
                                    {item.preparationTimeMinutes}m
                                  </span>
                                ) : null}
                              </div>

                              <button
                                type="button"
                                onClick={() => setActiveItem(item)}
                                className="mt-2 block cursor-pointer text-left text-base font-semibold text-charcoal hover:text-terracotta"
                              >
                                {item.name}
                              </button>

                              {item.description ? (
                                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-ink">
                                  {item.description}
                                </p>
                              ) : null}
                            </div>

                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="h-20 w-20 shrink-0 rounded-xl border border-warm-border object-cover"
                              />
                            ) : null}
                          </div>

                          <div className="mt-4 flex items-center justify-between gap-3 border-t border-warm-border/70 pt-3">
                            <span className="text-base font-semibold text-charcoal">
                              {formatCurrency(item.price, restaurant.currency)}
                            </span>

                            {!item.isAvailable ? (
                              <Button size="sm" variant="outline" disabled>
                                Unavailable
                              </Button>
                            ) : inCart ? (
                              <div className="flex items-center gap-2">
                                <div className="inline-flex items-center gap-1 rounded-lg border border-terracotta/40 bg-terracotta-soft/50 p-0.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateQuantity(item.id, inCart.quantity - 1)
                                    }
                                    aria-label={`Decrease ${item.name}`}
                                    className="rounded p-1 text-terracotta hover:bg-card"
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <span className="w-6 text-center text-xs font-semibold text-charcoal">
                                    {inCart.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateQuantity(item.id, inCart.quantity + 1)
                                    }
                                    aria-label={`Increase ${item.name}`}
                                    className="rounded p-1 text-terracotta hover:bg-card"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <Button size="sm" onClick={() => handleSaveCartItem(item, 1, '')}>
                                <Plus className="h-3.5 w-3.5" />
                                Add
                              </Button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>
        </>
      )}

      {cartSummary.count > 0 ? (
        <div className="fixed right-0 bottom-0 left-0 z-40 border-t border-warm-border bg-card/95 px-4 py-3 shadow-lg">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-terracotta-soft text-terracotta">
                <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-charcoal">
                  {cartSummary.count} {cartSummary.count === 1 ? 'item' : 'items'} in cart
                </p>
                <p className="text-xs text-muted-ink">
                  Estimated subtotal{' '}
                  {formatCurrency(cartSummary.estimatedSubtotal, restaurant.currency)}
                </p>
              </div>
            </div>

            <Button onClick={() => setCartOpen(true)}>Review &amp; Checkout</Button>
          </div>
        </div>
      ) : null}

      <ItemDetailModal
        item={activeItem}
        currency={restaurant.currency}
        initialQuantity={activeItem ? (cart[activeItem.id]?.quantity ?? 0) : 0}
        initialInstructions={activeItem ? (cart[activeItem.id]?.specialInstructions ?? '') : ''}
        onClose={() => setActiveItem(null)}
        onSave={handleSaveCartItem}
      />

      <CartCheckoutDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cartItems={cartItems}
        currency={restaurant.currency}
        settings={settings}
        selectedPaymentMethod={selectedPaymentMethod}
        onSelectPaymentMethod={(method) => {
          resetIdempotency();
          setSelectedPaymentMethod(method);
        }}
        orderInstructions={orderInstructions}
        onChangeOrderInstructions={(value) => {
          resetIdempotency();
          setOrderInstructions(value);
        }}
        onUpdateQuantity={handleUpdateQuantity}
        onSubmitOrder={() => void handleSubmitOrder()}
        submitting={submitting}
        submitError={submitError}
      />
    </div>
  );
}
