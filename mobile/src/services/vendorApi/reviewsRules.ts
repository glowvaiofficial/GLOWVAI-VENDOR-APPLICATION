/**
 * Pure rules for Ratings and reviews (GET /api/vendor/reviews): summary text, bar widths and tolerant reading of the
 * server answer. No native imports, so the unit tests run in Node.
 */

export const REVIEWS_PATH = '/api/vendor/reviews';

export type StarCount = 1 | 2 | 3 | 4 | 5;
export const STAR_LEVELS: readonly StarCount[] = [5, 4, 3, 2, 1];

export interface ReviewSummary {
  count: number;
  /** One decimal, 0 when there are no reviews. */
  average: number;
  distribution: Record<StarCount, number>;
}

export interface VendorReview {
  reviewId: string;
  productId: string;
  productTitle: string;
  rating: StarCount;
  title: string;
  body: string;
  displayName: string;
  verifiedPurchase: boolean;
  createdAt: number;
}

export interface ReviewsData {
  summary: ReviewSummary;
  reviews: VendorReview[];
}

/** "No reviews", "1 review", "12 reviews". */
export function reviewCountText(count: number): string {
  if (!count || count < 0) return 'No reviews';
  return `${count} ${count === 1 ? 'review' : 'reviews'}`;
}

/** "4.3", or "0.0" when there is no average. */
export function averageText(average: number): string {
  return (Number.isFinite(average) && average > 0 ? average : 0).toFixed(1);
}

/** Bar width as a whole percent (0 to 100) of all reviews. */
export function barPercent(n: number, total: number): number {
  if (!total || total <= 0 || !n || n <= 0) return 0;
  return Math.min(100, Math.round((n / total) * 100));
}

/** How many of the five stars are filled for an average (rounded to the nearest whole star). */
export function filledStars(average: number): number {
  if (!Number.isFinite(average) || average <= 0) return 0;
  return Math.max(0, Math.min(5, Math.round(average)));
}

export function ratingLabel(rating: number): string {
  return `${rating} out of 5 stars`;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export const EMPTY_SUMMARY: ReviewSummary = { count: 0, average: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };

function normalizeSummary(raw: unknown, reviews: VendorReview[]): ReviewSummary {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = o.distribution && typeof o.distribution === 'object' ? (o.distribution as Record<string, unknown>) : {};
  const distribution: Record<StarCount, number> = {
    1: Math.max(0, Math.round(num(d['1']))),
    2: Math.max(0, Math.round(num(d['2']))),
    3: Math.max(0, Math.round(num(d['3']))),
    4: Math.max(0, Math.round(num(d['4']))),
    5: Math.max(0, Math.round(num(d['5']))),
  };
  const fromBars = STAR_LEVELS.reduce((t, k) => t + distribution[k], 0);
  const count = Math.max(0, Math.round(num(o.count))) || fromBars || reviews.length;
  return { count, average: Math.max(0, Math.min(5, num(o.average))), distribution };
}

/** Reads the server answer. Missing fields are skipped or defaulted; this never throws. */
export function normalizeReviews(raw: unknown): ReviewsData {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(o.reviews) ? o.reviews : [];
  const reviews: VendorReview[] = [];
  list.forEach((r, i) => {
    if (!r || typeof r !== 'object') return;
    const x = r as Record<string, unknown>;
    const rating = Math.round(num(x.rating));
    if (rating < 1 || rating > 5) return;
    reviews.push({
      reviewId: str(x.reviewId) || `review-${i}`,
      productId: str(x.productId),
      productTitle: str(x.productTitle),
      rating: rating as StarCount,
      title: str(x.title).trim(),
      body: str(x.body).trim(),
      displayName: str(x.displayName).trim(),
      verifiedPurchase: x.verifiedPurchase === true,
      createdAt: num(x.createdAt),
    });
  });
  return { summary: normalizeSummary(o.summary, reviews), reviews };
}
