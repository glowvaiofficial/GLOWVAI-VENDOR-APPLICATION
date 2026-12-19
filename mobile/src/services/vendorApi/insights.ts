/** Stock suggestions, Restock list and offers from the shop backend. Read only. Pure rules are in insightsRules.ts. */
import { vendorFetch } from './http';
import { normalizeOffers, normalizeRecommendations, normalizeRestock } from './insightsRules';

export * from './insightsRules';

export const insightsApi = {
  recommendations: async () => normalizeRecommendations(await vendorFetch<unknown>('/api/vendor/recommendations')),
  restock: async () => normalizeRestock(await vendorFetch<unknown>('/api/vendor/restock')),
  offers: async () => normalizeOffers(await vendorFetch<unknown>('/api/vendor/offers')),
};
