import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-warm-border bg-card p-8 text-center">
      <p className="text-xs font-semibold uppercase tracking-wider text-terracotta">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-charcoal">Page not found</h1>
      <p className="mt-2 text-sm text-muted-ink">
        The requested route does not exist in this Phase 1 application shell.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 rounded-lg bg-terracotta px-4 py-2 text-sm font-medium text-white hover:bg-terracotta-hover"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Home
      </Link>
    </div>
  );
}
