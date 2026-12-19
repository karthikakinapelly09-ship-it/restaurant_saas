export type InterfacePortal = 'customer' | 'admin' | 'kitchen';

export interface PortalNavItem {
  id: InterfacePortal;
  label: string;
  path: string;
  description: string;
}
