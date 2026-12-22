import { UtensilsCrossed } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '../utils/format';

type MenuItemImageVariant = 'thumb' | 'card' | 'modal';

interface MenuItemImageProps {
  src: string | null | undefined;
  alt: string;
  variant?: MenuItemImageVariant;
  className?: string;
}

const VARIANT_BOX_CLASSES: Record<MenuItemImageVariant, string> = {
  thumb: 'h-12 w-12 shrink-0 rounded-lg',
  card: 'h-24 w-24 shrink-0 rounded-xl sm:h-28 sm:w-28',
  modal: 'aspect-[4/3] w-full rounded-xl',
};

const VARIANT_ICON_CLASSES: Record<MenuItemImageVariant, string> = {
  thumb: 'h-4 w-4',
  card: 'h-6 w-6',
  modal: 'h-10 w-10',
};

export function MenuItemImage({ src, alt, variant = 'card', className }: MenuItemImageProps) {
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setLoadFailed(false);
  }, [src]);

  const trimmedSrc = src?.trim() || null;

  if (!trimmedSrc || loadFailed) {
    return (
      <div
        role="img"
        aria-label={`${alt} placeholder`}
        className={cn(
          'flex items-center justify-center border border-warm-border bg-muted-surface/70 text-muted-ink',
          VARIANT_BOX_CLASSES[variant],
          className,
        )}
      >
        <UtensilsCrossed className={VARIANT_ICON_CLASSES[variant]} aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={trimmedSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setLoadFailed(true)}
      className={cn(
        'border border-warm-border bg-muted-surface/40 object-cover',
        VARIANT_BOX_CLASSES[variant],
        className,
      )}
    />
  );
}
