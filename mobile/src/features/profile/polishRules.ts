/** Pure rules for verification status and pin checks (no UI imports, so they run in unit tests). */
import type { VendorState } from '../../services/vendorApi/account';

export interface StateView {
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  banner: string | null;
}

/**
 * The status shown next to the documents list. Approval alone never reads "Approved" while the documents list
 * says something is missing: `docsComplete` is null until the documents have loaded (then the plain state shows).
 */
export function verificationView(base: StateView, state: VendorState, docsComplete: boolean | null): StateView {
  if ((state === 'APPROVED_ACTIVE' || state === 'APPROVED_PAUSED') && docsComplete === false) {
    return {
      label: state === 'APPROVED_ACTIVE' ? 'Approved, documents pending' : base.label,
      tone: 'warning',
      banner: base.banner ?? 'Your store is approved. Some documents are not on file yet, so please upload them below.',
    };
  }
  return base;
}

/** True when every document slot is uploaded and none is asked for again. */
export function documentsComplete(rows: { status: string }[]): boolean {
  return rows.length > 0 && rows.every(r => r.status === 'uploaded');
}

/** City/pincode vs the saved pin: true only when the pin is clearly in another region (pincode area prefix vs known metro boxes). */
const CITY_BOXES: { match: RegExp; lat: [number, number]; lng: [number, number] }[] = [
  { match: /bengaluru|bangalore/i, lat: [12.7, 13.3], lng: [77.3, 77.9] },
  { match: /mumbai|navi mumbai|thane/i, lat: [18.8, 19.5], lng: [72.7, 73.2] },
  { match: /delhi|new delhi|gurugram|gurgaon|noida|ghaziabad|faridabad/i, lat: [28.1, 29.0], lng: [76.8, 77.7] },
  { match: /chennai/i, lat: [12.8, 13.3], lng: [79.9, 80.4] },
  { match: /hyderabad|secunderabad/i, lat: [17.1, 17.8], lng: [78.1, 78.8] },
  { match: /kolkata|howrah/i, lat: [22.3, 22.9], lng: [88.1, 88.6] },
  { match: /pune/i, lat: [18.3, 18.8], lng: [73.6, 74.1] },
  { match: /ahmedabad/i, lat: [22.8, 23.3], lng: [72.3, 72.8] },
];

export function pinMismatch(city: string | undefined | null, c: { latitude: number; longitude: number } | null | undefined): boolean {
  if (!city || !c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) return false;
  const box = CITY_BOXES.find(b => b.match.test(city));
  if (!box) return false; // unknown city: say nothing rather than guess
  const pad = 0.5; // about 50 km of slack around the city box
  return c.latitude < box.lat[0] - pad || c.latitude > box.lat[1] + pad || c.longitude < box.lng[0] - pad || c.longitude > box.lng[1] + pad;
}

