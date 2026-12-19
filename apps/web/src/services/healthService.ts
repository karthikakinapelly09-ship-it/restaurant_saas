import { API_ROUTES, type HealthCheckResponse } from '@restaurant-saas/shared';

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export async function fetchApiHealth(signal?: AbortSignal): Promise<HealthCheckResponse> {
  const response = await fetch(`${API_BASE_URL}${API_ROUTES.HEALTH}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!response.ok && response.status !== 503) {
    throw new Error(`Health check failed with status ${response.status}`);
  }

  return (await response.json()) as HealthCheckResponse;
}
