/**
 * Address lookup for the store pin. The app never talks to a map or geocoding service itself: it asks the GlowVai
 * server (GET /api/shop/places/reverse, same host as the vendor API), which resolves the point with Google.
 * Returns the place, or null when Google knows no address there. Throws VendorApiError on a failed call.
 */
import { parsePlace, reversePath, type Place } from '../../features/profile/placeLookup';
import type { Coordinates } from '../../features/profile/storeSettings';
import { vendorFetch } from './http';

export async function reverseLookup(point: Coordinates): Promise<Place | null> {
  const res = await vendorFetch<{ ok: true; place: unknown }>(reversePath(point));
  return parsePlace(res.place);
}
