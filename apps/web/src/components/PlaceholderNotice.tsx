import type { LucideIcon } from 'lucide-react';

interface PlaceholderNoticeProps {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  description: string;
  plannedCapabilities: string[];
}

export function PlaceholderNotice({
  icon: Icon,
  eyebrow,
  title,
  description,
  plannedCapabilities,
}: PlaceholderNoticeProps) {
  return (
    <section className="mx-auto max-w-3xl rounded-2xl border border-warm-border bg-card p-8 shadow-xs">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-terracotta-soft text-terracotta">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-terracotta">
            {eyebrow}
          </p>
          <h1 className="text-2xl font-semibold text-charcoal">{title}</h1>
        </div>
      </div>

      <p className="text-sm leading-relaxed text-muted-ink">{description}</p>

      <div className="mt-6 rounded-xl border border-warm-border bg-muted-surface/60 p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-charcoal">
          Phase 1 Foundation Status
        </h2>
        <p className="mt-1 text-xs text-muted-ink">
          Route shell and tenant-aware data models are ready. Full workflow arrives in upcoming
          phases:
        </p>
        <ul className="mt-3 space-y-2 text-sm text-charcoal">
          {plannedCapabilities.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-terracotta" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
