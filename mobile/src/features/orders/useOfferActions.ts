/**
 * Accept and decline for one offer, shared by the offer detail screen and the incoming-offer alert.
 * Nothing is shown as done until the server confirms (accept and decline wait for the reply).
 * File: mobile/src/features/orders/useOfferActions.ts
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import useVendorStore, { normalizeOrder, type Order } from '../../store/useVendorStore';
import { VendorApiError, friendlyError } from '../../services/vendorApi/http';
import { missingStockFrom, ordersApi, type DeclineReason, type MissingStock } from '../../services/vendorApi/orders';
import { invalidateInventory, loadInventory } from '../catalog/inventory';
import { soundService } from '../../services/sound';
import { withTimeout } from './model';
import { refreshOrdersNow } from './sync';
import { isMineNow, orderReached } from './confirmAfterDrop';

const REQUEST_TIMEOUT_MS = 20_000;

export type OfferPhase = 'idle' | 'accepting' | 'accepted' | 'declining' | 'declined' | 'taken' | 'cancelled' | 'gone';

export function useOfferActions(order: Order, onInteract?: () => void) {
  const upsertOrder = useVendorStore(st => st.upsertOrder);
  const removeOrders = useVendorStore(st => st.removeOrders);
  const dismissOffer = useVendorStore(st => st.dismissOffer);
  const [phase, setPhase] = useState<OfferPhase>('idle');
  const [error, setError] = useState('');
  const [missing, setMissing] = useState<MissingStock[]>([]);
  const mounted = useRef(true);
  const orderId = order.orderId;

  useEffect(() => () => { mounted.current = false; }, []);
  useEffect(() => {
    setPhase('idle');
    setError('');
    setMissing([]);
  }, [orderId]);

  const accept = useCallback(async () => {
    if (phase !== 'idle') return;
    onInteract?.();
    setError('');
    setMissing([]);
    setPhase('accepting');
    try {
      const res = await withTimeout(ordersApi.accept(orderId), REQUEST_TIMEOUT_MS);
      if (!mounted.current) return;
      const accepted = res.order
        ? normalizeOrder(res.order)
        : { ...order, isOffer: false, status: 'VENDOR_ACCEPTED', acceptedAt: Date.now(), updatedAt: Date.now() };
      upsertOrder(accepted);
      if (!res.order) void refreshOrdersNow();
      invalidateInventory();
      void loadInventory(true);
      soundService.playSuccessDing();
      setPhase('accepted');
    } catch (err) {
      if (!mounted.current) return;
      const code = err instanceof VendorApiError ? err.code : err instanceof Error && err.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK';
      switch (code) {
        case 'ORDER_ALREADY_ASSIGNED':
          removeOrders([orderId]);
          setPhase('taken');
          break;
        case 'ORDER_CANCELLED':
          removeOrders([orderId]);
          setPhase('cancelled');
          break;
        case 'NOT_ELIGIBLE':
        case 'NOT_FOUND':
          removeOrders([orderId]);
          setPhase('gone');
          break;
        case 'OUT_OF_STOCK':
          setMissing(missingStockFrom(err instanceof VendorApiError ? err.details : undefined));
          setError(friendlyError(err));
          void loadInventory(true);
          setPhase('idle');
          break;
        case 'TIMEOUT':
        case 'NETWORK': {
          setError('Checking with GlowVai. The order may already be yours.');
          const mine = await orderReached(orderId, isMineNow);
          if (!mounted.current) return;
          if (mine) {
            setError('');
            invalidateInventory();
            void loadInventory(true);
            soundService.playSuccessDing();
            setPhase('accepted');
          } else {
            setError(code === 'TIMEOUT' ? 'GlowVai did not answer in time. Try again.' : friendlyError(err));
            setPhase('idle');
          }
          break;
        }
        default:
          setError(friendlyError(err));
          setPhase('idle');
      }
    }
  }, [phase, orderId, order, onInteract, upsertOrder, removeOrders]);

  /** Returns true when the server confirmed the decline. */
  const decline = useCallback(
    async (reason: DeclineReason, note?: string): Promise<boolean> => {
      if (phase !== 'idle') return false;
      onInteract?.();
      setError('');
      setPhase('declining');
      try {
        await withTimeout(ordersApi.decline(orderId, reason, reason === 'OTHER' ? note : undefined), REQUEST_TIMEOUT_MS);
        if (!mounted.current) return true;
        dismissOffer(orderId);
        setPhase('declined');
        return true;
      } catch (err) {
        if (!mounted.current) return false;
        const code = err instanceof VendorApiError ? err.code : '';
        if (code === 'ORDER_ALREADY_ASSIGNED' || code === 'NOT_ELIGIBLE' || code === 'NOT_FOUND') {
          dismissOffer(orderId);
          setPhase(code === 'ORDER_ALREADY_ASSIGNED' ? 'taken' : 'gone');
          return true;
        }
        if (code === 'ORDER_CANCELLED') {
          dismissOffer(orderId);
          setPhase('cancelled');
          return true;
        }
        setError(err instanceof Error && err.name === 'TimeoutError' ? 'GlowVai did not answer in time. Try again.' : friendlyError(err));
        setPhase('idle');
        return false;
      }
    },
    [phase, orderId, onInteract, dismissOffer],
  );

  const clearError = useCallback(() => {
    setError('');
    setMissing([]);
  }, []);

  return { phase, error, missing, accept, decline, clearError };
}
