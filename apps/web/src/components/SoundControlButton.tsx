import { BellRing, Volume2, VolumeX } from 'lucide-react';
import { useNotificationSound } from '../contexts/contextStore';
import { cn } from '../utils/format';

interface SoundControlButtonProps {
  variant?: 'light' | 'dark';
}

export function SoundControlButton({ variant = 'light' }: SoundControlButtonProps) {
  const { soundStatus, enableSound, muteSound } = useNotificationSound();

  if (soundStatus === 'needs_activation') {
    return (
      <button
        type="button"
        onClick={() => void enableSound()}
        data-sound-status="needs_activation"
        className={cn(
          'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
          variant === 'dark'
            ? 'border-amber-gold bg-amber-gold text-charcoal hover:bg-amber-gold/90'
            : 'border-amber-gold bg-amber-soft text-charcoal hover:bg-amber-gold/20',
        )}
      >
        <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
        Enable Sound
      </button>
    );
  }

  if (soundStatus === 'enabled') {
    return (
      <button
        type="button"
        onClick={muteSound}
        data-sound-status="enabled"
        title="Notification sounds are active. Click to mute."
        className={cn(
          'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
          variant === 'dark'
            ? 'border-forest/60 bg-forest text-white hover:bg-forest/90'
            : 'border-forest/30 bg-forest-soft text-forest hover:bg-forest/15',
        )}
      >
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
        Sound ON
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void enableSound()}
      data-sound-status="muted"
      title="Notification sounds are muted. Click to enable."
      className={cn(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
        variant === 'dark'
          ? 'border-white/25 bg-white/10 text-white/85 hover:bg-white/20'
          : 'border-warm-border bg-muted-surface text-muted-ink hover:text-charcoal',
      )}
    >
      <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
      Sound OFF
    </button>
  );
}
