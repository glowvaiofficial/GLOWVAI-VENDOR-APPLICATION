/**
 * Pure rules for when the incoming-offer sheet may open. An offer is only for an order still at
 * PLACED that this device has not already answered (accepted or declined). Answered order ids are
 * kept for 24 hours so a refresh or app restart never reopens the sheet.
 * File: mobile/src/features/orders/offerGuard.ts
 */
export const HANDLED_TTL_MS = 24 * 60 * 60 * 1000;

/** order id -> when this device handled it (ms since epoch). */
export type HandledOffers = Record<string, number>;

export interface OfferCandidate {
  orderId: string;
  status: string;
  isOffer?: boolean;
  cancelled?: boolean;
}

/** True when the offer sheet may open for this order. */
export function shouldShowOffer(
  order: OfferCandidate | null | undefined,
  handled: HandledOffers,
  now: number = Date.now(),
): boolean {
  if (!order || !order.orderId) return false;
  if (order.cancelled || order.isOffer !== true) return false;
  if (order.status !== 'PLACED') return false;
  const at = handled[order.orderId];
  if (typeof at === 'number' && now - at < HANDLED_TTL_MS) return false;
  return true;
}

/** Adds an id and drops entries older than 24 hours. */
export function markHandled(handled: HandledOffers, orderId: string, now: number = Date.now()): HandledOffers {
  return { ...pruneHandled(handled, now), [orderId]: now };
}

export function pruneHandled(handled: HandledOffers, now: number = Date.now()): HandledOffers {
  const out: HandledOffers = {};
  for (const [id, at] of Object.entries(handled || {})) {
    if (typeof at === 'number' && now - at < HANDLED_TTL_MS) out[id] = at;
  }
  return out;
}
