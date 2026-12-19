/**
 * Pure rules for the money screens: settlements, ledger and monthly statement
 * (GET /api/vendor/settlements, /settlements/{id}, /ledger, /statement). Tolerant reading of the server answer, labels and
 * month helpers (India time). No native imports, so the unit tests run in Node. Nothing is invented: a figure the
 * server did not send is null and the screen leaves it out.
 */

export type PayoutStatus = 'PENDING' | 'ON_HOLD' | 'RELEASED';
export type EntryType = 'SALE' | 'RETURN' | 'PAYOUT';

export interface Settlement {
  id: string;
  period: string;
  status: PayoutStatus | null;
  gross: number;
  commission: number;
  netPayout: number;
  orderCount: number;
  utr: string | null;
  paidAt: number | null;
  createdAt: number | null;
}

export interface SettlementOrder {
  orderId: string;
  deliveredAt: number | null;
  itemCount: number;
  itemsValue: number;
}

export interface LedgerEntry {
  id: string;
  type: EntryType;
  at: number;
  amount: number;
  orderId: string | null;
  settlementId: string | null;
  utr: string | null;
  commission: number | null;
  netPaid: number | null;
  dateApproximate: boolean;
  balance: number;
}

export interface LedgerPage {
  openingBalance: number;
  closingBalance: number;
  totals: { sales: number; returns: number; paidOut: number; commission: number };
  entries: LedgerEntry[];
  nextCursor: string | null;
  truncated: boolean;
  fromDay: string;
  toDay: string;
}

export interface Statement {
  month: string;
  ordersDelivered: number;
  grossSales: number;
  returns: number;
  returnCount: number;
  netSales: number;
  payoutsReceived: { count: number; netPaid: number; commission: number };
  taxNote: string;
  truncated: boolean;
}

const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const nOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const sOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const rec = (v: unknown): Record<string, any> => (v && typeof v === 'object' ? (v as Record<string, any>) : {});

export function normalizeSettlement(raw: unknown): Settlement | null {
  const r = rec(raw);
  const id = s(r.id);
  if (!id) return null;
  const status = s(r.status).toUpperCase();
  return {
    id,
    period: s(r.period),
    status: status === 'PENDING' || status === 'ON_HOLD' || status === 'RELEASED' ? status : null,
    gross: n(r.gross),
    commission: n(r.commission),
    netPayout: n(r.netPayout),
    orderCount: n(r.orderCount),
    utr: sOrNull(r.utr),
    paidAt: nOrNull(r.paidAt),
    createdAt: nOrNull(r.createdAt),
  };
}

export function normalizeSettlementList(res: unknown): { settlements: Settlement[]; nextCursor: string | null } {
  const r = rec(res);
  const list = Array.isArray(r.settlements) ? r.settlements : [];
  return {
    settlements: list.map(normalizeSettlement).filter((x): x is Settlement => x !== null),
    nextCursor: sOrNull(r.nextCursor),
  };
}

export function normalizeSettlementDetail(res: unknown): { settlement: Settlement | null; orders: SettlementOrder[]; ordersTotal: number; ordersTruncated: boolean } {
  const r = rec(res);
  const orders = (Array.isArray(r.orders) ? r.orders : [])
    .map((o: unknown): SettlementOrder | null => {
      const x = rec(o);
      return s(x.orderId) ? { orderId: s(x.orderId), deliveredAt: nOrNull(x.deliveredAt), itemCount: n(x.itemCount), itemsValue: n(x.itemsValue) } : null;
    })
    .filter((o: SettlementOrder | null): o is SettlementOrder => o !== null);
  return { settlement: normalizeSettlement(r.settlement), orders, ordersTotal: n(r.ordersTotal) || orders.length, ordersTruncated: r.ordersTruncated === true };
}

export function normalizeLedger(res: unknown): LedgerPage {
  const r = rec(res);
  const t = rec(r.totals);
  const entries: LedgerEntry[] = (Array.isArray(r.entries) ? r.entries : []).flatMap((e: unknown) => {
    const x = rec(e);
    const type = s(x.type);
    if (!s(x.id) || (type !== 'SALE' && type !== 'RETURN' && type !== 'PAYOUT')) return [];
    return [
      {
        id: s(x.id), type: type as EntryType, at: n(x.at), amount: n(x.amount), orderId: sOrNull(x.orderId), settlementId: sOrNull(x.settlementId),
        utr: sOrNull(x.utr), commission: nOrNull(x.commission), netPaid: nOrNull(x.netPaid), dateApproximate: x.dateApproximate === true, balance: n(x.balance),
      },
    ];
  });
  return {
    openingBalance: n(r.openingBalance),
    closingBalance: n(r.closingBalance),
    totals: { sales: n(t.sales), returns: n(t.returns), paidOut: n(t.paidOut), commission: n(t.commission) },
    entries,
    nextCursor: sOrNull(r.nextCursor),
    truncated: r.truncated === true,
    fromDay: s(r.fromDay),
    toDay: s(r.toDay),
  };
}

export function normalizeStatement(res: unknown): Statement {
  const r = rec(res);
  const p = rec(r.payoutsReceived);
  return {
    month: s(r.month),
    ordersDelivered: n(r.ordersDelivered),
    grossSales: n(r.grossSales),
    returns: n(r.returns),
    returnCount: n(r.returnCount),
    netSales: n(r.netSales),
    payoutsReceived: { count: n(p.count), netPaid: n(p.netPaid), commission: n(p.commission) },
    taxNote: s(r.taxNote) || 'GlowVai does not add tax to customer bills.',
    truncated: r.truncated === true,
  };
}

export const payoutStatusLabel = (st: PayoutStatus | null): string =>
  st === 'RELEASED' ? 'Paid' : st === 'ON_HOLD' ? 'On hold' : st === 'PENDING' ? 'Being prepared' : 'Status unknown';
export const payoutStatusTone = (st: PayoutStatus | null): 'success' | 'warning' | 'neutral' =>
  st === 'RELEASED' ? 'success' : st === 'ON_HOLD' || st === 'PENDING' ? 'warning' : 'neutral';

export const entryLabel = (e: Pick<LedgerEntry, 'type' | 'orderId' | 'settlementId'>): string =>
  e.type === 'SALE' ? `Sale, order ${e.orderId ?? ''}`.trim() : e.type === 'RETURN' ? `Refund, order ${e.orderId ?? ''}`.trim() : `Payout ${e.settlementId ?? ''}`.trim();

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const IST = 330 * 60_000;

/** "YYYY-MM" of the India-time month containing an instant. */
export function monthOf(ms: number): string {
  return new Date(ms + IST).toISOString().slice(0, 7);
}
/** Moves a "YYYY-MM" by whole months (negative goes back). */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[(m || 1) - 1] ?? ''} ${y}`.trim();
}
/** The next month is only offered up to the current month. */
export const canGoForward = (month: string, nowMs: number): boolean => month < monthOf(nowMs);

/** Ledger window: the last `days` India-time days, as YYYY-MM-DD pairs. */
export function lastDays(days: number, nowMs: number): { from: string; to: string } {
  const to = new Date(nowMs + IST).toISOString().slice(0, 10);
  const from = new Date(nowMs + IST - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
}
