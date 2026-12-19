import type {
  AuthRestaurantSummary,
  LoginRequestDto,
  PublicMenuByQrResponseDto,
  StaffDto,
} from '@restaurant-saas/shared';
import { createContext, useContext } from 'react';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  message?: string;
  tone: ToastTone;
}

export interface ToastContextValue {
  toasts: ToastItem[];
  notify: (toast: Omit<ToastItem, 'id'>) => void;
  dismiss: (id: string) => void;
}

export interface AuthContextValue {
  staff: StaffDto | null;
  restaurant: AuthRestaurantSummary | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  login: (credentials: LoginRequestDto) => Promise<StaffDto>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

export interface CustomerQrContextValue {
  qrToken: string | null;
  menuData: PublicMenuByQrResponseDto | null;
  loading: boolean;
  error: string | null;
  loadByQrToken: (qrToken: string, restaurantSlug?: string, force?: boolean) => Promise<void>;
  clearCustomerContext: () => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);
export const AuthContext = createContext<AuthContextValue | null>(null);
export const CustomerQrContext = createContext<CustomerQrContextValue | null>(null);

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export function useCustomerQr(): CustomerQrContextValue {
  const context = useContext(CustomerQrContext);
  if (!context) {
    throw new Error('useCustomerQr must be used within a CustomerQrProvider');
  }
  return context;
}
