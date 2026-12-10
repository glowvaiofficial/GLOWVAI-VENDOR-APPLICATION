/** Pure helpers for the interactive store map: camera plans and the scroll lock. No React, no native modules. */
import type { Coordinates } from './storeSettings';

export type MapPin = { kind: 'store' | 'me'; point: Coordinates | null | undefined };

const ok = (c: Coordinates | null | undefined): c is Coordinates =>
  !!c && Number.isFinite(c.latitude) && Number.isFinite(c.longitude) && Math.abs(c.latitude) <= 90 && Math.abs(c.longitude) <= 180;

export type CameraPlan =
  | { type: 'none' }
  | { type: 'center'; point: Coordinates; delta: number }
  | { type: 'fit'; points: Coordinates[] };

/** "Show everyone": nothing, one pin (centre on it) or fit all known pins. Missing points are dropped. */
export function showAllPlan(pins: MapPin[]): CameraPlan {
  const pts = pins.map(p => p.point).filter(ok);
  if (pts.length === 0) return { type: 'none' };
  if (pts.length === 1) return { type: 'center', point: pts[0], delta: 0.01 };
  return { type: 'fit', points: pts };
}

export const LOCATE_DENIED_COPY = 'Allow location to centre the map on you.';
export const LOCATE_FAILED_COPY = 'Could not find your position yet. Try again in a moment.';

/** "Locate me": centre on a real fix, nothing for an unusable one. */
export function locatePlan(fix: Coordinates | null | undefined): CameraPlan {
  return ok(fix) ? { type: 'center', point: { latitude: fix.latitude, longitude: fix.longitude }, delta: 0.004 } : { type: 'none' };
}

/** Map touches currently active; the parent ScrollView is locked while above zero. */
let touches = 0;
const listeners = new Set<(locked: boolean) => void>();
export function mapTouch(delta: 1 | -1): void {
  const before = touches > 0;
  touches = Math.max(0, touches + delta);
  const after = touches > 0;
  if (before !== after) listeners.forEach(l => l(after));
}
export function resetMapTouches(): void {
  touches = 0;
  listeners.forEach(l => l(false));
}
export function subscribeMapLock(l: (locked: boolean) => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export const isMapLocked = () => touches > 0;
