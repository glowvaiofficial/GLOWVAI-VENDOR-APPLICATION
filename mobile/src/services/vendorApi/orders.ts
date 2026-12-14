/**
 * Orders: the vendor's order offers and own orders, from the GlowVai vendor API.
 * Contract: docs/VENDOR_API.md (GET /api/vendor/orders, accept, decline, packed, VendorOrder).
 *
 * The server sends only the vendor-safe projection: reference, items, quantities, items value
 * and times; the customer's first name only after this store accepted. Never a phone number,
 * address, location or payment detail.
 */
import { vendorFetch } from './http';
import { readApproachLine, type ApproachLine } from '../../features/orders/approachLine';

export interface VendorOrderItem {
  productId: string;
  title: string;
  brand: string;
  quantity: number;
  unitPrice: number;
  imageUrl: string;
  /** Set when the item is a variant (size, shade, pack). */
  variantId?: string | null;
  variantLabel?: string | null;
}

export type SubstitutionPreference = 'ALLOW_SUBSTITUTE' | 'NO_SUBSTITUTE' | 'CALL_ME';

/** Read-only on the vendor side: the customer sets it, the store cannot change it. */
export const SUBSTITUTION_LABEL: Record<SubstitutionPreference, string> = {
  ALLOW_SUBSTITUTE: 'Allow a similar substitute',
  NO_SUBSTITUTE: 'Do not substitute',
  CALL_ME: 'Call me before any change',
};

export type TimelineStage = 'ACCEPTED' | 'PACKED' | 'HANDED_TO_RIDER';

export interface TimelineEvent {
  stage: TimelineStage;
  at: number | null;
}

/** The only order shape the app receives. */
export interface VendorOrder {
  orderId: string;
  reference: string;
  status: string;
  vendorStatus: string | null;
  isOffer: boolean;
  items: VendorOrderItem[];
  itemCount: number;
  /** Sum of unitPrice x quantity. Not the customer's bill and not the store's earnings. */
  itemsValue: number;
  placedAt: number;
  updatedAt: number;
  acceptedAt?: number;
  packedAt?: number;
  /** Offers only: placedAt plus 10 minutes. Advisory; an overdue offer can still be accepted. */
  offerExpiresAt?: number;
  customerFirstName?: string;
  cancelled: boolean;
  cancellationReason?: string;
  substitutionPreference?: SubstitutionPreference | null;
  /** Only the stages this order has reached (my orders). */
  timeline?: TimelineEvent[];
}

/** A waiting order in the store's area that the store cannot fill from its own stock. No customer details, ever. */
export interface UnfillableOrder {
  orderId: string;
  reference: string;
  placedAt: number;
  missing: { title: string; need: number; have: number }[];
}

export interface OrdersPage {
  serverTime: number;
  offers: VendorOrder[];
  orders: VendorOrder[];
  removed: string[];
  /** True on a first load: the client replaces its lists instead of merging. */
  full: boolean;
  /** Waiting orders this store cannot fill (a current snapshot, newest first, at most 5). */
  unfillable?: unknown;
}

export type DeclineReason = 'OUT_OF_STOCK' | 'STORE_BUSY' | 'CLOSING_SOON' | 'ITEM_DAMAGED' | 'OTHER';

export const DECLINE_REASONS: { code: DeclineReason; label: string }[] = [
  { code: 'OUT_OF_STOCK', label: 'Item out of stock' },
  { code: 'STORE_BUSY', label: 'Store too busy' },
  { code: 'CLOSING_SOON', label: 'Closing soon' },
  { code: 'ITEM_DAMAGED', label: 'Item damaged' },
  { code: 'OTHER', label: 'Other reason' },
];

/** Longest note the server accepts with the OTHER reason. */
export const DECLINE_NOTE_MAX = 200;

/** One line of the OUT_OF_STOCK error's `details.missing`. */
export interface MissingStock {
  productId: string;
  title: string;
  need: number;
  have: number;
}

const path = (orderId: string, action: string) =>
  `/api/vendor/orders/${encodeURIComponent(orderId)}/${action}`;

export interface RiderEta {
  minutes: number;
  km: number;
  /** The approach road and the partner's rounded position, when the server sent them. */
  line: ApproachLine | null;
}

export const ordersApi = {
  /** Road minutes and km from the assigned delivery partner to this store (null when there is nothing to say). No position or name. */
  riderEta: async (orderId: string): Promise<RiderEta | null> => {
    const res = await vendorFetch<{ ok: true; eta?: { minutes?: unknown; km?: unknown } | null; line?: unknown }>(path(orderId, 'rider-eta'));
    const m = Number(res.eta?.minutes);
    const k = Number(res.eta?.km);
    return res.eta && Number.isFinite(m) && Number.isFinite(k) ? { minutes: Math.max(1, Math.round(m)), km: Math.max(0, k), line: readApproachLine(res.line) } : null;
  },
  /** First load without `since` (or 0); later polls pass `since = serverTime - 5000`. */
  list: (since?: number) =>
    vendorFetch<{ ok: true } & OrdersPage>(
      since && since > 0 ? `/api/vendor/orders?since=${Math.floor(since)}` : '/api/vendor/orders',
    ),
  accept: (orderId: string) =>
    // Accept is safe to repeat: the second one finds the order already this store's and answers the same.
    vendorFetch<{ ok: true; order?: VendorOrder }>(path(orderId, 'accept'), { method: 'POST', body: {}, retry: true }),
  decline: (orderId: string, reason: DeclineReason, note?: string) =>
    vendorFetch<{ ok: true }>(path(orderId, 'decline'), {
      method: 'POST',
      body: reason === 'OTHER' ? { reason, note: (note || '').trim().slice(0, DECLINE_NOTE_MAX) } : { reason },
    }),
  /** "Cannot fulfil": gives an accepted or packed order back to GlowVai (the customer's order is not cancelled). */
  giveBack: (orderId: string, reason: DeclineReason, note?: string) =>
    vendorFetch<{ ok: true }>(path(orderId, 'cancel'), {
      method: 'POST',
      body: reason === 'OTHER' ? { reason, note: (note || '').trim().slice(0, DECLINE_NOTE_MAX) } : { reason },
    }),
  packed: (orderId: string, checkedProductIds: string[]) =>
    vendorFetch<{ ok: true; order?: VendorOrder }>(path(orderId, 'packed'), {
      method: 'POST',
      body: { checkedProductIds },
    }),
  /**
   * Packed to ready for pickup: starts rider dispatch and issues the pickup code. Never retried after a lost answer
   * (writes are not retried); the server treats an already-ready order as success, so pressing again is safe.
   */
  ready: (orderId: string) =>
    vendorFetch<{ ok: true; order?: VendorOrder }>(path(orderId, 'ready'), { method: 'POST', body: {} }),
};

/** Reads `details.missing` from an OUT_OF_STOCK error, keeping only well-formed lines. */
export function missingStockFrom(details: Record<string, unknown> | undefined): MissingStock[] {
  const raw = details?.missing;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((m: any) => ({
      productId: typeof m?.productId === 'string' ? m.productId : '',
      title: typeof m?.title === 'string' && m.title.trim() ? m.title.trim() : 'An item',
      need: Number.isFinite(Number(m?.need)) ? Number(m.need) : 0,
      have: Number.isFinite(Number(m?.have)) ? Math.max(0, Number(m.have)) : 0,
    }))
    .filter(m => m.productId || m.title);
}
