/**
 * Pure rules for the stock-and-offers screens: GET /api/vendor/recommendations, /restock and /offers. Tolerant reading
 * of the server answer, plain-words lines and the Restock list share text. No native imports, so the unit tests run in Node.
 * Nothing is invented: a figure the server did not send is left out.
 */

export interface FastLowStockItem {
  productId: string;
  name: string;
  soldLast30: number;
  stock: number;
  daysCover: number;
}

export interface SoldBeforeUnavailableItem {
  productId: string;
  name: string;
  soldLast30: number;
  stock: number | null;
  reason: 'out_of_stock' | 'not_listed';
}

export interface Recommendations {
  ordersConsidered: number;
  truncated: boolean;
  enoughHistory: boolean;
  minOrdersNeeded: number;
  fastLowStock: FastLowStockItem[];
  soldBeforeUnavailable: SoldBeforeUnavailableItem[];
}

export interface RestockItem {
  productId: string;
  name: string;
  stock: number;
  threshold: number;
  soldLast30: number;
}

export interface RestockList {
  defaultThreshold: number;
  items: RestockItem[];
}

export interface OfferProduct {
  productId: string;
  name: string;
}

export interface Offer {
  id: string;
  type: 'COUPON' | 'PROMO';
  title: string;
  description: string;
  code: string | null;
  validUntil: string | null;
  appliesToAllProducts: boolean;
  yourProducts: OfferProduct[];
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function normalizeRecommendations(raw: unknown): Recommendations {
  const r = rec(raw);
  const fastLowStock: FastLowStockItem[] = [];
  for (const x of arr(r.fastLowStock)) {
    const o = rec(x);
    const productId = str(o.productId);
    const name = str(o.name);
    if (!productId || !name) continue;
    fastLowStock.push({ productId, name, soldLast30: count(o.soldLast30), stock: count(o.stock), daysCover: typeof o.daysCover === 'number' && o.daysCover > 0 ? o.daysCover : 0 });
  }
  const soldBeforeUnavailable: SoldBeforeUnavailableItem[] = [];
  for (const x of arr(r.soldBeforeUnavailable)) {
    const o = rec(x);
    const productId = str(o.productId);
    const name = str(o.name);
    if (!productId || !name) continue;
    soldBeforeUnavailable.push({
      productId,
      name,
      soldLast30: count(o.soldLast30),
      stock: typeof o.stock === 'number' && Number.isFinite(o.stock) ? Math.max(0, Math.floor(o.stock)) : null,
      reason: o.reason === 'not_listed' ? 'not_listed' : 'out_of_stock',
    });
  }
  return {
    ordersConsidered: count(r.ordersConsidered),
    truncated: r.truncated === true,
    enoughHistory: r.enoughHistory === true,
    minOrdersNeeded: count(r.minOrdersNeeded),
    fastLowStock,
    soldBeforeUnavailable,
  };
}

export function normalizeRestock(raw: unknown): RestockList {
  const r = rec(raw);
  const items: RestockItem[] = [];
  for (const x of arr(r.items)) {
    const o = rec(x);
    const productId = str(o.productId);
    const name = str(o.name);
    if (!productId || !name) continue;
    items.push({ productId, name, stock: count(o.stock), threshold: count(o.threshold), soldLast30: count(o.soldLast30) });
  }
  return { defaultThreshold: count(r.defaultThreshold), items };
}

export function normalizeOffers(raw: unknown): Offer[] {
  const out: Offer[] = [];
  for (const x of arr(rec(raw).offers)) {
    const o = rec(x);
    const id = str(o.id);
    const title = str(o.title);
    if (!id || !title) continue;
    const yourProducts: OfferProduct[] = [];
    for (const p of arr(o.yourProducts)) {
      const po = rec(p);
      const productId = str(po.productId);
      const name = str(po.name);
      if (productId && name) yourProducts.push({ productId, name });
    }
    out.push({
      id,
      type: o.type === 'COUPON' ? 'COUPON' : 'PROMO',
      title,
      description: str(o.description),
      code: str(o.code) || null,
      validUntil: str(o.validUntil) || null,
      appliesToAllProducts: o.appliesToAllProducts === true,
      yourProducts,
    });
  }
  return out;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Sold 12 in 30 days, 4 left, about 10 days of stock". */
export function fastLowStockLine(i: FastLowStockItem): string {
  const days = Math.max(1, Math.round(i.daysCover));
  return `Sold ${i.soldLast30} in 30 days, ${i.stock} left, about ${plural(days, 'day', 'days')} of stock`;
}

export function soldBeforeLine(i: SoldBeforeUnavailableItem): string {
  const sold = `Sold ${i.soldLast30} in 30 days`;
  return i.reason === 'not_listed' ? `${sold}, not on your list now` : `${sold}, out of stock now`;
}

/** Plain-text Restock list for the share sheet: one line per item. */
export function restockShareText(items: RestockItem[]): string {
  if (items.length === 0) return '';
  const lines = items.map(i => `${i.name}: ${i.stock} left, sold ${i.soldLast30} in the last 30 days`);
  return ['Restock list', ...lines].join('\n');
}

/** "Valid until 31 Dec 2026" in India time, or null when there is no end date. */
export function validUntilLabel(iso: string | null): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t + 330 * 60_000);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `Valid until ${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
