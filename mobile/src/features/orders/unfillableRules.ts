/**
 * The "orders you cannot fill" notice: reads the server's list defensively and words the line for each missing item.
 * File: mobile/src/features/orders/unfillableRules.ts
 */
import type { UnfillableOrder } from '../../services/vendorApi/orders';

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** At most 5 well-formed entries; anything else is dropped. */
export function parseUnfillable(raw: unknown): UnfillableOrder[] {
  if (!Array.isArray(raw)) return [];
  const out: UnfillableOrder[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const orderId = text(o.orderId, 40);
    if (!orderId) continue;
    const missing = (Array.isArray(o.missing) ? o.missing : [])
      .map(m => (m && typeof m === 'object' ? (m as Record<string, unknown>) : null))
      .filter((m): m is Record<string, unknown> => !!m && !!text(m.title, 80))
      .map(m => ({ title: text(m.title, 80), need: count(m.need), have: count(m.have) }))
      .slice(0, 6);
    if (missing.length === 0) continue;
    out.push({ orderId, reference: text(o.reference, 40) || orderId, placedAt: count(o.placedAt), missing });
    if (out.length === 5) break;
  }
  return out;
}

/** "Face Cream: need 2, you have 0" */
export function missingLine(m: { title: string; need: number; have: number }): string {
  return `${m.title}: need ${m.need}, you have ${m.have}`;
}

/** The notice heading, or null when nothing is waiting. */
export function unfillableHeading(n: number): string | null {
  if (n <= 0) return null;
  return n === 1 ? 'An order is waiting that you cannot fill' : `${n} orders are waiting that you cannot fill`;
}
