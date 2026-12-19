import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useToast, type ToastTone } from '../../contexts/contextStore';
import { cn } from '../../utils/format';

const TONE_STYLES: Record<ToastTone, string> = {
  info: 'border-warm-border bg-card text-charcoal',
  success: 'border-forest/35 bg-forest-soft text-forest',
  warning: 'border-amber-gold/35 bg-amber-soft text-amber-gold',
  error: 'border-crimson/35 bg-crimson-soft text-crimson',
};

function ToastIcon({ tone }: { tone: ToastTone }) {
  switch (tone) {
    case 'success':
      return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'warning':
    case 'error':
      return <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />;
    default:
      return <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

export function ToastContainer() {
  const { toasts, dismiss } = useToast();

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={cn(
            'pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-md',
            TONE_STYLES[toast.tone],
          )}
        >
          <ToastIcon tone={toast.tone} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{toast.title}</p>
            {toast.message ? <p className="mt-0.5 text-xs opacity-90">{toast.message}</p> : null}
          </div>
          <button
            type="button"
            onClick={() => dismiss(toast.id)}
            aria-label="Dismiss notification"
            className="rounded p-1 opacity-75 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
