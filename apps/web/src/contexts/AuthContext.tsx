import type { AuthRestaurantSummary, LoginRequestDto, StaffDto } from '@restaurant-saas/shared';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { registerUnauthorizedHandler } from '../services/apiClient';
import { fetchAuthenticatedStaffApi, loginStaffApi } from '../services/authService';
import { clearStaffAccessToken, getStaffAccessToken, setStaffAccessToken } from '../utils/storage';
import { AuthContext, useToast, type AuthContextValue } from './contextStore';

export function AuthProvider({ children }: { children: ReactNode }) {
  const { notify } = useToast();
  const [accessToken, setAccessToken] = useState<string | null>(() => getStaffAccessToken());
  const [staff, setStaff] = useState<StaffDto | null>(null);
  const [restaurant, setRestaurant] = useState<AuthRestaurantSummary | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(() =>
    Boolean(getStaffAccessToken()),
  );

  const clearSession = useCallback(() => {
    clearStaffAccessToken();
    setAccessToken(null);
    setStaff(null);
    setRestaurant(null);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      clearSession();
      notify({
        tone: 'warning',
        title: 'Session expired',
        message: 'Please sign in again to continue.',
      });
    });

    return () => {
      registerUnauthorizedHandler(null);
    };
  }, [clearSession, notify]);

  useEffect(() => {
    const token = getStaffAccessToken();
    if (!token) {
      setIsInitializing(false);
      return;
    }

    const controller = new AbortController();
    fetchAuthenticatedStaffApi(token, controller.signal)
      .then((profile) => {
        setAccessToken(token);
        setStaff(profile.staff);
        setRestaurant(profile.restaurant);
        setIsInitializing(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        clearSession();
        setIsInitializing(false);
      });

    return () => {
      controller.abort();
    };
  }, [clearSession]);

  const login = useCallback(async (credentials: LoginRequestDto): Promise<StaffDto> => {
    const response = await loginStaffApi(credentials);
    setStaffAccessToken(response.accessToken);
    setAccessToken(response.accessToken);
    setStaff(response.staff);
    setRestaurant(response.restaurant);
    return response.staff;
  }, []);

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const refreshProfile = useCallback(async () => {
    const token = getStaffAccessToken();
    if (!token) {
      clearSession();
      return;
    }
    const profile = await fetchAuthenticatedStaffApi(token);
    setStaff(profile.staff);
    setRestaurant(profile.restaurant);
  }, [clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      staff,
      restaurant,
      accessToken,
      isAuthenticated: Boolean(staff && restaurant && accessToken),
      isInitializing,
      login,
      logout,
      refreshProfile,
    }),
    [staff, restaurant, accessToken, isInitializing, login, logout, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
