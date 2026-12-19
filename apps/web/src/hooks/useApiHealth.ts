import type { HealthCheckResponse } from '@restaurant-saas/shared';
import { useEffect, useState } from 'react';
import { fetchApiHealth } from '../services/healthService';

interface UseApiHealthState {
  data: HealthCheckResponse | null;
  loading: boolean;
  error: string | null;
}

export function useApiHealth(): UseApiHealthState {
  const [state, setState] = useState<UseApiHealthState>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();

    fetchApiHealth(controller.signal)
      .then((data) => {
        setState({ data, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setState({
          data: null,
          loading: false,
          error: err instanceof Error ? err.message : 'Unable to reach API',
        });
      });

    return () => {
      controller.abort();
    };
  }, []);

  return state;
}
