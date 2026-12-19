import type { PublicMenuByQrResponseDto } from '@restaurant-saas/shared';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiClientError } from '../services/apiClient';
import { fetchPublicMenuByQrApi } from '../services/publicService';
import { CustomerQrContext, type CustomerQrContextValue } from './contextStore';

export function CustomerQrProvider({ children }: { children: ReactNode }) {
  const [qrToken, setQrToken] = useState<string | null>(null);
  const [menuData, setMenuData] = useState<PublicMenuByQrResponseDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeKeyRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadByQrToken = useCallback(
    async (nextQrToken: string, restaurantSlug?: string, force = false): Promise<void> => {
      const cacheKey = `${nextQrToken}:${restaurantSlug ?? ''}`;
      if (!force && activeKeyRef.current === cacheKey && menuData !== null) {
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);
      setQrToken(nextQrToken);

      try {
        const data = await fetchPublicMenuByQrApi(nextQrToken, restaurantSlug, controller.signal);
        activeKeyRef.current = cacheKey;
        setMenuData(data);
        setLoading(false);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        activeKeyRef.current = null;
        setMenuData(null);
        setLoading(false);
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load restaurant menu for this QR code.',
        );
      }
    },
    [menuData],
  );

  const clearCustomerContext = useCallback(() => {
    abortRef.current?.abort();
    activeKeyRef.current = null;
    setQrToken(null);
    setMenuData(null);
    setError(null);
    setLoading(false);
  }, []);

  const value = useMemo<CustomerQrContextValue>(
    () => ({
      qrToken,
      menuData,
      loading,
      error,
      loadByQrToken,
      clearCustomerContext,
    }),
    [qrToken, menuData, loading, error, loadByQrToken, clearCustomerContext],
  );

  return <CustomerQrContext.Provider value={value}>{children}</CustomerQrContext.Provider>;
}
