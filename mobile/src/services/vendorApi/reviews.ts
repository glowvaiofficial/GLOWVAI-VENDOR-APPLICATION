/**
 * Approved customer reviews of products from this store's orders, from GET /api/vendor/reviews (newest first, up to
 * 50). Read only. vendorFetch keeps the last good answer and serves it when GlowVai cannot be reached.
 * The pure rules are in reviewsRules.ts.
 */
import { vendorFetch } from './http';
import { normalizeReviews, REVIEWS_PATH, type ReviewsData } from './reviewsRules';

export * from './reviewsRules';

export const reviewsApi = {
  get: async (): Promise<ReviewsData> => normalizeReviews(await vendorFetch<unknown>(REVIEWS_PATH)),
};
