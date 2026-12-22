const STAFF_TOKEN_STORAGE_KEY = 'tableflow_staff_access_token';
const CUSTOMER_ORDERS_STORAGE_KEY = 'tableflow_customer_order_sessions';
const SOUND_PREFERENCE_STORAGE_KEY = 'tableflow_staff_sound_preference';

export type SoundPreference = 'enabled' | 'muted';

export function getSoundPreference(): SoundPreference {
  try {
    const raw = window.localStorage.getItem(SOUND_PREFERENCE_STORAGE_KEY);
    return raw === 'muted' ? 'muted' : 'enabled';
  } catch {
    return 'enabled';
  }
}

export function setSoundPreference(preference: SoundPreference): void {
  try {
    window.localStorage.setItem(SOUND_PREFERENCE_STORAGE_KEY, preference);
  } catch {
    // Ignore storage errors
  }
}

export interface CustomerOrderSession {
  orderId: string;
  qrToken: string;
  customerOrderToken: string;
  savedAt: string;
}

export function getStaffAccessToken(): string | null {
  try {
    return window.sessionStorage.getItem(STAFF_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStaffAccessToken(token: string): void {
  try {
    window.sessionStorage.setItem(STAFF_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

export function clearStaffAccessToken(): void {
  try {
    window.sessionStorage.removeItem(STAFF_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function readCustomerOrderMap(): Record<string, CustomerOrderSession> {
  try {
    const raw = window.sessionStorage.getItem(CUSTOMER_ORDERS_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, CustomerOrderSession>)
      : {};
  } catch {
    return {};
  }
}

export function saveCustomerOrderSession(
  orderId: string,
  qrToken: string,
  customerOrderToken: string,
): void {
  try {
    const current = readCustomerOrderMap();
    current[orderId] = {
      orderId,
      qrToken,
      customerOrderToken,
      savedAt: new Date().toISOString(),
    };
    window.sessionStorage.setItem(CUSTOMER_ORDERS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

export function getCustomerOrderSession(orderId: string): CustomerOrderSession | null {
  const map = readCustomerOrderMap();
  return map[orderId] ?? null;
}

export function clearCustomerOrderSession(orderId: string): void {
  try {
    const current = readCustomerOrderMap();
    delete current[orderId];
    window.sessionStorage.setItem(CUSTOMER_ORDERS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}
