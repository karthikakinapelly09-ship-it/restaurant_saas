import type {
  AuthRestaurantSummary,
  LoginRequestDto,
  OrderDetailDto,
  OrderRealtimeEventPayload,
  PublicMenuByQrResponseDto,
  StaffDto,
  WaiterRequestDto,
} from '@restaurant-saas/shared';
import { createContext, useContext } from 'react';
import type { SoundPreference } from '../utils/storage';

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

export type SoundStatus = 'enabled' | 'needs_activation' | 'muted';

export interface NotificationSoundContextValue {
  preference: SoundPreference;
  audioActivated: boolean;
  soundStatus: SoundStatus;
  enableSound: () => Promise<boolean>;
  muteSound: () => void;
  playNewOrderCue: () => boolean;
  playWaiterRequestCue: () => boolean;
}

export interface StaffRealtimeContextValue {
  connected: boolean;
  waiterRequests: WaiterRequestDto[];
  pendingWaiterCount: number;
  activeWaiterCount: number;
  waiterLoading: boolean;
  waiterError: string | null;
  refreshWaiterRequests: () => Promise<void>;
  acknowledgeWaiterRequest: (requestId: string) => Promise<WaiterRequestDto>;
  resolveWaiterRequest: (requestId: string) => Promise<WaiterRequestDto>;
  registerOrderIds: (orderIds: string[]) => void;
  syncOrdersNow: (activeOnly?: boolean) => void;
  subscribeOrderEvents: (listener: (payload: OrderRealtimeEventPayload) => void) => () => void;
  subscribeSyncOrders: (listener: (orders: OrderDetailDto[]) => void) => () => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);
export const AuthContext = createContext<AuthContextValue | null>(null);
export const CustomerQrContext = createContext<CustomerQrContextValue | null>(null);
export const NotificationSoundContext = createContext<NotificationSoundContextValue | null>(null);
export const StaffRealtimeContext = createContext<StaffRealtimeContextValue | null>(null);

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

export function useNotificationSound(): NotificationSoundContextValue {
  const context = useContext(NotificationSoundContext);
  if (!context) {
    throw new Error('useNotificationSound must be used within a NotificationSoundProvider');
  }
  return context;
}

export function useStaffRealtime(): StaffRealtimeContextValue {
  const context = useContext(StaffRealtimeContext);
  if (!context) {
    throw new Error('useStaffRealtime must be used within a StaffRealtimeProvider');
  }
  return context;
}
