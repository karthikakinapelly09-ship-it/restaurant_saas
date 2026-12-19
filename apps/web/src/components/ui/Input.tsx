import { forwardRef, useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '../../utils/format';

interface BaseFieldProps {
  label?: string;
  error?: string;
  hint?: string;
}

type InputProps = BaseFieldProps & InputHTMLAttributes<HTMLInputElement>;

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, id, className, ...props },
  ref,
) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={fieldId} className="block text-sm font-medium text-charcoal">
          {label}
        </label>
      ) : null}
      <input
        ref={ref}
        id={fieldId}
        className={cn(
          'w-full rounded-lg border bg-card px-3.5 py-2 text-sm text-charcoal placeholder:text-muted-ink/70 focus:outline-2 focus:outline-offset-1 focus:outline-terracotta disabled:bg-muted-surface disabled:opacity-70',
          error ? 'border-crimson' : 'border-warm-border',
          className,
        )}
        {...props}
      />
      {error ? (
        <p role="alert" className="text-xs font-medium text-crimson">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-ink">{hint}</p>
      ) : null}
    </div>
  );
});

type TextareaProps = BaseFieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, error, hint, id, className, ...props },
  ref,
) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={fieldId} className="block text-sm font-medium text-charcoal">
          {label}
        </label>
      ) : null}
      <textarea
        ref={ref}
        id={fieldId}
        className={cn(
          'w-full rounded-lg border bg-card px-3.5 py-2 text-sm text-charcoal placeholder:text-muted-ink/70 focus:outline-2 focus:outline-offset-1 focus:outline-terracotta disabled:bg-muted-surface disabled:opacity-70',
          error ? 'border-crimson' : 'border-warm-border',
          className,
        )}
        {...props}
      />
      {error ? (
        <p role="alert" className="text-xs font-medium text-crimson">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-ink">{hint}</p>
      ) : null}
    </div>
  );
});
