import type { MenuItemDto } from '@restaurant-saas/shared';

export interface CartItem {
  menuItem: MenuItemDto;
  quantity: number;
  specialInstructions: string;
}
