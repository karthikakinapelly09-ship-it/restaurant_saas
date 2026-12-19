import type { StaffRole } from '@restaurant-saas/shared';

export interface TenantContext {
  restaurantId: string;
  staffId?: string;
  role?: StaffRole;
}

export interface AuthenticatedStaffContext {
  staffId: string;
  restaurantId: string;
  restaurantSlug: string;
  role: StaffRole;
  email: string;
  name: string;
}
