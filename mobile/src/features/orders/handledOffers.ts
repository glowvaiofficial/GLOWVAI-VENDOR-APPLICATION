/**
 * Keeps the handled-offer ids on this device (AsyncStorage) so they survive an app restart.
 * Rules live in offerGuard.ts.
 * File: mobile/src/features/orders/handledOffers.ts
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { pruneHandled, type HandledOffers } from './offerGuard';

const KEY = 'glowvai.vendor.handledOffers.v1';

export async function loadHandledOffers(): Promise<HandledOffers> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? pruneHandled(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export async function saveHandledOffers(handled: HandledOffers): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(pruneHandled(handled)));
  } catch {
    // Not saved: the offer may reopen after a restart, but never during this session.
  }
}
