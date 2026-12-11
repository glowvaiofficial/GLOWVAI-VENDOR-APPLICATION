/**
 * Pure rules for the Returns list (GET /api/vendor/returns): labels, tones, filters and tolerant reading of the
 * server answer. Read only: GlowVai staff decide every return. No native imports, so the unit tests run in Node.
 */

export const RETURNS_PATH = '/api/vendor/returns';

export type ReturnType = 'RETURN' | 'REPLACEMENT';
export type ReturnReason = 'DAMAGED' | 'WRONG_ITEM' | 'EXPIRED_OR_DEFECTIVE' | 'NOT_AS_DESCRIBED' | 'NO_LONGER_NEEDED';
export type ReturnStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'PICKUP_SCHEDULED'
  | 'RECEIVED'
  | 'REFUNDED'
  | 'REPLACEMENT_SHIPPED'
  | 'CLOSED';

export type ReturnFilter = 'all' | 'open' | 'closed';
export type ReturnTone = 'warning' | 'success' | 'danger' | 'neutral';

export interface ReturnItem {
  productId: string;
  title: string;
  quantity: number;
}

export interface VendorReturn {
  returnId: string;
  orderId: string;
  /** Null when the server sent a value this app does not know. */
  type: ReturnType | null;
  reason: ReturnReason | null;
  status: ReturnStatus | null;
  items: ReturnItem[];
  createdAt: number;
  updatedAt: number;
}

const OPEN: readonly ReturnStatus[] = ['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED', 'RECEIVED', 'REPLACEMENT_SHIPPED'];
const CLOSED: readonly ReturnStatus[] = ['REJECTED', 'REFUNDED', 'CLOSED'];

export const FILTER_OPTIONS: { key: ReturnFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'closed', label: 'Closed' },
];

/** Unknown statuses are treated as open so a return is never hidden from "Open". */
export function isOpenStatus(status: ReturnStatus | null): boolean {
  return status === null || OPEN.includes(status);
}

export function filterReturns(list: VendorReturn[], filter: ReturnFilter): VendorReturn[] {
  if (filter === 'all') return list;
  return list.filter(r => (filter === 'open' ? isOpenStatus(r.status) : !isOpenStatus(r.status)));
}

export function filterCounts(list: VendorReturn[]): Record<ReturnFilter, number> {
  const open = list.filter(r => isOpenStatus(r.status)).length;
  return { all: list.length, open, closed: list.length - open };
}

const STATUS_LABEL: Record<ReturnStatus, string> = {
  REQUESTED: 'Requested',
  APPROVED: 'Approved',
  REJECTED: 'Not approved',
  PICKUP_SCHEDULED: 'Pickup planned',
  RECEIVED: 'Received by GlowVai',
  REFUNDED: 'Refunded',
  REPLACEMENT_SHIPPED: 'Replacement sent',
  CLOSED: 'Closed',
};

export function statusLabel(status: ReturnStatus | null): string {
  return status ? STATUS_LABEL[status] : 'Being checked';
}

export function statusTone(status: ReturnStatus | null): ReturnTone {
  switch (status) {
    case 'REQUESTED':
    case 'APPROVED':
    case 'PICKUP_SCHEDULED':
    case 'RECEIVED':
      return 'warning';
    case 'REFUNDED':
    case 'REPLACEMENT_SHIPPED':
    case 'CLOSED':
      return 'success';
    case 'REJECTED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function typeLabel(type: ReturnType | null): string {
  return type === 'REPLACEMENT' ? 'Replacement' : 'Return';
}

const REASON_LABEL: Record<ReturnReason, string> = {
  DAMAGED: 'Arrived damaged',
  WRONG_ITEM: 'Wrong item sent',
  EXPIRED_OR_DEFECTIVE: 'Expired or faulty',
  NOT_AS_DESCRIBED: 'Not as described',
  NO_LONGER_NEEDED: 'Customer changed their mind',
};

export function reasonLabel(reason: ReturnReason | null): string {
  return reason ? REASON_LABEL[reason] : 'Reason not given';
}

/** "2 x Product name" */
export function itemLine(item: ReturnItem): string {
  return `${item.quantity} x ${item.title}`;
}

/** A short reference for an order id, for example "#A1B2C3". */
export function orderRef(orderId: string): string {
  const id = orderId.replace(/[^A-Za-z0-9]/g, '');
  return id ? `#${id.slice(-6).toUpperCase()}` : 'Order';
}

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | null =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : null;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

const TYPES: readonly ReturnType[] = ['RETURN', 'REPLACEMENT'];
const REASONS = Object.keys(REASON_LABEL) as ReturnReason[];
const STATUSES = Object.keys(STATUS_LABEL) as ReturnStatus[];

function normalizeItems(raw: unknown): ReturnItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ReturnItem[] = [];
  for (const it of raw) {
    if (!it || typeof it !== 'object') continue;
    const o = it as Record<string, unknown>;
    const title = str(o.title).trim();
    if (!title) continue;
    out.push({ productId: str(o.productId), title, quantity: Math.max(1, Math.round(num(o.quantity)) || 1) });
  }
  return out;
}

/** Reads the server answer. Anything missing or odd is skipped or defaulted; this never throws. */
export function normalizeReturns(raw: unknown): VendorReturn[] {
  const list = raw && typeof raw === 'object' ? (raw as { returns?: unknown }).returns : null;
  if (!Array.isArray(list)) return [];
  const out: VendorReturn[] = [];
  list.forEach((r, i) => {
    if (!r || typeof r !== 'object') return;
    const o = r as Record<string, unknown>;
    const orderId = str(o.orderId);
    const returnId = str(o.returnId) || `${orderId}-${i}`;
    out.push({
      returnId,
      orderId,
      type: pick(o.type, TYPES),
      reason: pick(o.reason, REASONS),
      status: pick(o.status, STATUSES),
      items: normalizeItems(o.items),
      createdAt: num(o.createdAt),
      updatedAt: num(o.updatedAt),
    });
  });
  return out;
}
