import { Activity } from 'lucide-react';
import { useApiHealth } from '../hooks/useApiHealth';

export function HealthBadge() {
  const { data, loading, error } = useApiHealth();

  if (loading) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-warm-border bg-muted-surface px-3 py-1 text-xs font-medium text-muted-ink">
        <Activity className="h-3.5 w-3.5 animate-pulse" />
        Checking API...
      </span>
    );
  }

  const isHealthy = !error && data?.status === 'ok' && data.database.status === 'connected';

  return (
    <span
      className={
        isHealthy
          ? 'inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800'
          : 'inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800'
      }
      title={
        error ?? `API: ${data?.status ?? 'unknown'} | DB: ${data?.database.status ?? 'unknown'}`
      }
    >
      <span
        className={
          isHealthy ? 'h-2 w-2 rounded-full bg-emerald-600' : 'h-2 w-2 rounded-full bg-amber-500'
        }
      />
      {isHealthy ? 'API & DB Connected' : 'API Offline / Degraded'}
    </span>
  );
}
