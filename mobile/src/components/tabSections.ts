/**
 * Which bottom tab each screen belongs to. Pure (no React Native imports) so it is unit-tested.
 * Screens opened from Profile highlight Profile; Orders, Inventory, Earnings and Home keep their own.
 */
export type MobileTab = 'home' | 'orders' | 'catalog' | 'earnings' | 'profile';

/** Which tab each secondary screen belongs to, so the active tab is right on every screen. */
export const SECTION_OF: Record<string, MobileTab> = {
  home: 'home',
  analytics: 'home',
  notifications: 'profile',
  orders: 'orders',
  'order-detail': 'orders',
  'pack-order': 'orders',
  'ready-pickup': 'orders',
  returns: 'profile',
  messages: 'orders',
  catalog: 'catalog',
  'add-sku': 'catalog',
  'product-request': 'catalog',
  'recommended-skus': 'profile',
  expiry: 'catalog',
  procurement: 'profile',
  promotions: 'profile',
  earnings: 'earnings',
  'payout-detail': 'profile',
  'bank-edit': 'earnings',
  'tax-documents': 'profile',
  ledger: 'earnings',
  profile: 'profile',
  security: 'profile',
  team: 'profile',
  'multi-store': 'profile',
  compliance: 'profile',
  support: 'profile',
  'store-location': 'profile',
  'service-area': 'profile',
  'opening-hours': 'profile',
  reviews: 'profile',
};


/** "/orders", "/(vendor)/orders" or "/order-detail?x=1" -> "orders" / "order-detail" */
export function routeNameFromPath(pathname: string | null | undefined): string {
  const clean = (pathname || '').split('?')[0].replace(/\/\([^)]+\)/g, '');
  const parts = clean.split('/').filter(Boolean);
  return parts[parts.length - 1] || 'home';
}

export function tabForPath(pathname: string | null | undefined): MobileTab | null {
  return SECTION_OF[routeNameFromPath(pathname)] ?? null;
}
