/**
 * Returns for this store's orders, from GET /api/vendor/returns (newest first, up to 50). Read only: GlowVai staff
 * decide every return. vendorFetch keeps the last good answer and serves it when GlowVai cannot be reached.
 * The pure rules are in returnsRules.ts.
 */
import { vendorFetch } from './http';
import { normalizeReturns, RETURNS_PATH, type VendorReturn } from './returnsRules';

export * from './returnsRules';

export const returnsApi = {
  list: async (): Promise<VendorReturn[]> => normalizeReturns(await vendorFetch<unknown>(RETURNS_PATH)),
};
