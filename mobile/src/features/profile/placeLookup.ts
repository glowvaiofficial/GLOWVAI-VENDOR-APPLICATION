/**
 * Pure rules for the store pin: the address the GlowVai server resolves for a map point (Google Geocoding, behind
 * GET /api/shop/places/reverse), when to ask again, and how it fills the address form. No React, no native modules.
 */
import type { Coordinates } from './storeSettings';

export interface Place {
  line1: string;
  area: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  formatted: string;
}

export const PLACE_NONE_COPY = 'We could not find an address for this point. You can type the address yourself.';
export const PLACE_ERROR_COPY = 'We could not look up the address. The pin is still saved; you can type the address yourself.';
export const PLACE_RESOLVING_COPY = 'Finding the address';
export const MAP_BLOCKED_COPY = 'The map is not available right now. Type your store address below instead.';

/** Server path for the address at a point (same host as the vendor API, under /api/shop). */
export function reversePath(point: Coordinates): string {
  return `/api/shop/places/reverse?lat=${point.latitude.toFixed(6)}&lng=${point.longitude.toFixed(6)}`;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** A server `place` object as a Place, or null when it is not one. */
export function parsePlace(raw: unknown): Place | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const lat = Number(p.lat);
  const lng = Number(p.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const place: Place = {
    line1: text(p.line1),
    area: text(p.area),
    landmark: text(p.landmark),
    city: text(p.city),
    state: text(p.state),
    pincode: text(p.pincode),
    lat,
    lng,
    formatted: text(p.formatted),
  };
  return place.formatted || place.line1 || place.area || place.city ? place : null;
}

/** The text shown under the map. */
export function placeLabel(place: Place): string {
  if (place.formatted) return place.formatted;
  return [place.line1, place.area, place.city, place.pincode].filter(Boolean).join(', ');
}

const EARTH_M = 6_371_000;

/** Metres between two points (haversine). */
export function distanceMeters(a: Coordinates, b: Coordinates): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Ask for a new address only when the pin really moved (the map also reports tiny settles). */
export function movedEnough(prev: Coordinates | null, next: Coordinates, metres = 8): boolean {
  return !prev || distanceMeters(prev, next) >= metres;
}

export interface AddressFields {
  address: string;
  locality: string;
  city: string;
  state: string;
  pincode: string;
}

const PINCODE_RE = /^[1-9]\d{5}$/;

/** Only the fields the vendor has left empty, filled from the place. Typed values are never replaced. */
export function fillUntouched(current: AddressFields, place: Place): Partial<AddressFields> {
  const out: Partial<AddressFields> = {};
  if (!current.address.trim() && place.line1) out.address = place.line1;
  if (!current.locality.trim() && (place.area || place.landmark)) out.locality = place.area || place.landmark;
  if (!current.city.trim() && place.city) out.city = place.city;
  if (!current.state.trim() && place.state) out.state = place.state;
  if (!current.pincode.trim() && PINCODE_RE.test(place.pincode)) out.pincode = place.pincode;
  return out;
}
