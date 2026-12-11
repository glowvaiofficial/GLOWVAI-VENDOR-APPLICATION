/**
 * After a dropped connection or a slow answer, the request may still have reached the server. Look at the store's own
 * orders a few times and report whether the order now satisfies `reached`, so the screen moves on instead of asking the
 * vendor to try again. File: mobile/src/features/orders/confirmAfterDrop.ts
 */
import useVendorStore, { type Order } from '../../store/useVendorStore';
import { refreshOrdersNow } from './sync';

/** Statuses at or after PACKED, in order. */
const FROM_PACKED = ['PACKED', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const FROM_READY = ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export const isMineNow = (o: Order) => !o.isOffer;
export const isPackedOrLater = (o: Order) => FROM_PACKED.includes(o.status);
export const isReadyOrLater = (o: Order) => FROM_READY.includes(o.status);

export async function orderReached(orderId: string, reached: (o: Order) => boolean, tries = 3, gapMs = 2500): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    try {
      await refreshOrdersNow({ full: true });
    } catch {
      // Still offline: try again shortly.
    }
    const found = useVendorStore.getState().orders.find(o => o.orderId === orderId);
    if (found && reached(found)) return true;
    if (i < tries - 1) await new Promise<void>(r => setTimeout(r, gapMs));
  }
  return false;
}
