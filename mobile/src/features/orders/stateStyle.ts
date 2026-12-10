/**
 * The one place that decides how an order state looks: label, chip colours, header tint and icon.
 * Cool colours only. Screens never pick a state colour themselves; they read this map.
 *
 *   Offer = brand blue, Preparing = indigo, Packed / Ready = teal, Rider assigned = blue,
 *   Out for delivery = solid brand blue, Delivered = green, Cancelled = red, Declined / Expired = slate.
 *
 * Pure (no React) so it is unit tested. File: mobile/src/features/orders/stateStyle.ts
 */
import { Colors, StateTones } from '../../theme/tokens';
import type { Order } from '../../store/useVendorStore';

export type OrderStateKey =
  | 'OFFER'
  | 'PREPARING'
  | 'PACKED'
  | 'READY'
  | 'RIDER_ASSIGNED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'UPDATING';

export interface OrderStateStyle {
  label: string;
  /** Ionicons glyph name. */
  icon: string;
  /** Main colour: dots, bars, borders of active parts. */
  color: string;
  /** Chip text and icon colour (meets AA on `bg`). */
  text: string;
  /** Chip and header tint background. */
  bg: string;
  border: string;
  /** Header tint for the whole order screen bar. */
  tint: string;
  /** Solid chip: white text on `color`. Used by Out for delivery. */
  solid?: boolean;
}

export const OrderStateStyles: Record<OrderStateKey, OrderStateStyle> = {
  OFFER: { label: 'New offer', icon: 'notifications', color: Colors.primary, text: StateTones.blueText, bg: StateTones.offerBg, border: Colors.primaryBorder, tint: StateTones.offerBg },
  PREPARING: { label: 'Preparing', icon: 'basket', color: Colors.indigo, text: StateTones.preparingText, bg: StateTones.preparingBg, border: Colors.indigoBorder, tint: StateTones.preparingTint },
  PACKED: { label: 'Packed', icon: 'cube', color: Colors.teal, text: StateTones.packedText, bg: StateTones.packedBg, border: Colors.tealBorder, tint: StateTones.packedTint },
  READY: { label: 'Ready for pickup', icon: 'checkmark-done', color: Colors.teal, text: StateTones.packedText, bg: StateTones.packedBg, border: Colors.tealBorder, tint: StateTones.packedTint },
  RIDER_ASSIGNED: { label: 'Rider assigned', icon: 'bicycle', color: Colors.primary, text: StateTones.blueText, bg: StateTones.riderBg, border: Colors.primaryBorder, tint: StateTones.riderTint },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', icon: 'navigate', color: Colors.primary, text: Colors.textOnPrimary, bg: Colors.primary, border: Colors.primary, tint: StateTones.riderBg, solid: true },
  DELIVERED: { label: 'Delivered', icon: 'checkmark-circle', color: Colors.success, text: StateTones.deliveredText, bg: StateTones.deliveredBg, border: Colors.successBorder, tint: StateTones.deliveredTint },
  CANCELLED: { label: 'Cancelled', icon: 'close-circle', color: Colors.danger, text: StateTones.cancelledText, bg: StateTones.cancelledBg, border: Colors.dangerBorder, tint: StateTones.cancelledTint },
  DECLINED: { label: 'Declined by you', icon: 'remove-circle', color: Colors.slate, text: Colors.slateText, bg: StateTones.slateBg, border: Colors.slateBorder, tint: Colors.slateLight },
  EXPIRED: { label: 'Expired', icon: 'time', color: Colors.slate, text: Colors.slateText, bg: StateTones.slateBg, border: Colors.slateBorder, tint: Colors.slateLight },
  UPDATING: { label: 'Updating', icon: 'sync', color: Colors.slate, text: Colors.slateText, bg: StateTones.slateBg, border: Colors.slateBorder, tint: Colors.slateLight },
};

type StateInput = Pick<Order, 'status' | 'isOffer' | 'cancelled'> & { dispatch?: Order['dispatch'] };

export function orderStateKey(order: StateInput | null | undefined): OrderStateKey {
  if (!order) return 'UPDATING';
  if (order.cancelled || order.status === 'CANCELLED') return 'CANCELLED';
  if (order.isOffer) return 'OFFER';
  switch (order.status) {
    case 'VENDOR_ACCEPTED':
      return 'PREPARING';
    case 'PACKED':
      return 'PACKED';
    case 'READY_FOR_PICKUP': {
      const d = order.dispatch?.state;
      return d === 'RIDER_ASSIGNED' || d === 'RIDER_AT_STORE' ? 'RIDER_ASSIGNED' : 'READY';
    }
    case 'OUT_FOR_DELIVERY':
      return 'OUT_FOR_DELIVERY';
    case 'DELIVERED':
      return 'DELIVERED';
    default:
      return 'UPDATING';
  }
}

export function orderStateStyle(order: StateInput | null | undefined): OrderStateStyle {
  return OrderStateStyles[orderStateKey(order)];
}

// ── Offer countdown ──────────────────────────────────────────────────────────

/** In the last 30 seconds the countdown turns red. Overdue is red too. */
export const COUNTDOWN_URGENT_MS = 30_000;

export type CountdownTone = 'normal' | 'urgent' | 'overdue';

export interface OfferTimer {
  tone: CountdownTone;
  text: string;
  msLeft: number;
  /** 0..1 of the offer window still left (for the progress bar). */
  fraction: number;
  color: string;
}

/** Null when the server sent no deadline. `startAt` is when the offer window opened (placedAt). */
export function offerTimer(expiresAt: number | null | undefined, now: number, startAt?: number | null): OfferTimer | null {
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= 0) return null;
  const msLeft = expiresAt - now;
  const total = typeof startAt === 'number' && startAt > 0 && expiresAt > startAt ? expiresAt - startAt : 10 * 60_000;
  const fraction = Math.min(1, Math.max(0, msLeft / total));
  if (msLeft <= 0) return { tone: 'overdue', text: 'Overdue', msLeft, fraction: 0, color: Colors.danger };
  const text = clock(msLeft);
  const tone: CountdownTone = msLeft <= COUNTDOWN_URGENT_MS ? 'urgent' : 'normal';
  return { tone, text, msLeft, fraction, color: tone === 'urgent' ? Colors.danger : Colors.primary };
}

// ── Pack-by timer ────────────────────────────────────────────────────────────

export type PackTone = 'comfortable' | 'soon' | 'overdue';

export interface PackTimer {
  tone: PackTone;
  text: string;
  msLeft: number;
  color: string;
  bg: string;
}

/** Green above 5 minutes left, blue from 5 minutes down to the deadline, red once overdue (same as the vendor website). Null without a deadline. */
export function packTimer(packBy: number | null | undefined, now: number): PackTimer | null {
  if (typeof packBy !== 'number' || !Number.isFinite(packBy) || packBy <= 0) return null;
  const msLeft = packBy - now;
  if (msLeft <= 0) return { tone: 'overdue', text: `Overdue by ${overdueClock(-msLeft)}`, msLeft, color: StateTones.overdueText, bg: Colors.dangerLight };
  const tone: PackTone = msLeft > 5 * 60_000 ? 'comfortable' : 'soon';
  const c = tone === 'comfortable' ? [StateTones.deliveredText, Colors.successLight] : [StateTones.blueText, Colors.primaryLight];
  return { tone, text: `${clock(msLeft)} left`, msLeft, color: c[0], bg: c[1] };
}

/** Under an hour reads 1:30; longer reads 6h 9m, never 369:03. */
function overdueClock(ms: number): string {
  const mins = Math.floor(Math.max(0, ms) / 60_000);
  if (mins < 60) return clock(ms);
  const h = Math.floor(mins / 60);
  return h < 24 ? `${h}h ${mins % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
}

function clock(ms: number): string {
  const secs = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

// ── Tabs ─────────────────────────────────────────────────────────────────────

export type OrderTab = 'offers' | 'preparing' | 'packed' | 'completed';
export const ORDER_TAB_LIST: { key: OrderTab; label: string }[] = [
  { key: 'offers', label: 'Offers' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'packed', label: 'Packed' },
  { key: 'completed', label: 'Completed' },
];

/** Which of the four tabs holds the order. Out for delivery, delivered and cancelled orders are all "Completed". */
export function tabOf(order: StateInput): OrderTab | null {
  switch (orderStateKey(order)) {
    case 'OFFER':
      return 'offers';
    case 'PREPARING':
      return 'preparing';
    case 'PACKED':
    case 'READY':
    case 'RIDER_ASSIGNED':
      return 'packed';
    case 'OUT_FOR_DELIVERY':
    case 'DELIVERED':
    case 'CANCELLED':
      return 'completed';
    default:
      return null;
  }
}

export function tabCounts(orders: StateInput[]): Record<OrderTab, number> {
  const out: Record<OrderTab, number> = { offers: 0, preparing: 0, packed: 0, completed: 0 };
  for (const o of orders) {
    const t = tabOf(o);
    if (t) out[t] += 1;
  }
  return out;
}

// ── Progress and timeline ────────────────────────────────────────────────────

export type StepState = 'done' | 'current' | 'pending' | 'failed';
export type StepKey = 'placed' | 'accepted' | 'packed' | 'ready' | 'rider' | 'pickedUp' | 'delivered' | 'cancelled';

export interface TimelineStep {
  key: StepKey;
  label: string;
  at: number | null;
  state: StepState;
  color: string;
}

type TimelineInput = Pick<Order, 'status' | 'isOffer' | 'cancelled' | 'placedAt' | 'acceptedAt' | 'packedAt'> & {
  stamps?: Order['stamps'];
  dispatch?: Order['dispatch'];
  timeline?: Order['timeline'];
  rider?: Order['rider'];
};

type RankInput = Pick<Order, 'status' | 'isOffer'> & { dispatch?: Order['dispatch']; stamps?: Order['stamps']; rider?: Order['rider'] };

/** How far the order has got: 0 placed, 1 accepted, 2 packed, 3 ready, 4 rider assigned, 5 picked up, 6 delivered. */
export function progressRank(o: RankInput): number {
  if (o.isOffer) return 0;
  let rank = 0;
  switch (o.status) {
    case 'VENDOR_ACCEPTED': rank = 1; break;
    case 'PACKED': rank = 2; break;
    case 'READY_FOR_PICKUP': rank = 3; break;
    case 'OUT_FOR_DELIVERY': rank = 5; break;
    case 'DELIVERED': rank = 6; break;
    default: rank = 0;
  }
  if (rank === 3) {
    const d = o.dispatch?.state;
    if (d === 'RIDER_ASSIGNED' || d === 'RIDER_AT_STORE' || o.stamps?.riderAssignedAt || o.rider) rank = 4;
    if (d === 'PICKED_UP' || o.stamps?.pickedUpAt) rank = 5;
  }
  return rank;
}

function stamp(o: TimelineInput, key: keyof NonNullable<Order['stamps']>): number | null {
  const v = o.stamps?.[key];
  return typeof v === 'number' && v > 0 ? v : null;
}

/** Times with a fallback to the older fields (placedAt, acceptedAt, packedAt, the timeline array). */
export function resolvedStamps(o: TimelineInput): Record<StepKey, number | null> {
  const ev = Array.isArray(o.timeline) ? o.timeline : [];
  const find = (stage: string) => ev.find(e => e.stage === stage)?.at ?? null;
  return {
    placed: stamp(o, 'placedAt') ?? (o.placedAt || null),
    accepted: stamp(o, 'acceptedAt') ?? o.acceptedAt ?? find('ACCEPTED'),
    packed: stamp(o, 'packedAt') ?? o.packedAt ?? find('PACKED'),
    ready: stamp(o, 'readyAt'),
    rider: stamp(o, 'riderAssignedAt'),
    pickedUp: stamp(o, 'pickedUpAt') ?? find('HANDED_TO_RIDER'),
    delivered: stamp(o, 'deliveredAt'),
    cancelled: stamp(o, 'cancelledAt'),
  };
}

const STEP_DEFS: { key: StepKey; label: string; rank: number }[] = [
  { key: 'placed', label: 'Order placed', rank: 0 },
  { key: 'accepted', label: 'Accepted by your store', rank: 1 },
  { key: 'packed', label: 'Packed', rank: 2 },
  { key: 'ready', label: 'Ready for pickup', rank: 3 },
  { key: 'rider', label: 'Rider assigned', rank: 4 },
  { key: 'pickedUp', label: 'Picked up', rank: 5 },
  { key: 'delivered', label: 'Delivered', rank: 6 },
];

const STEP_COLOR: Record<StepKey, string> = {
  placed: Colors.primary,
  accepted: Colors.indigo,
  packed: Colors.teal,
  ready: Colors.teal,
  rider: Colors.primary,
  pickedUp: Colors.primary,
  delivered: Colors.success,
  cancelled: Colors.danger,
};

/**
 * Rules for the read-only vertical timeline:
 *  - every step the order has reached is "done" with its time (null shows as "Time not recorded");
 *  - the next step is "current" (open order) and later ones "pending" (grey);
 *  - a cancelled order shows only the steps with a recorded time, then a red "Cancelled" step;
 *  - a delivered order has no pending steps.
 */
export function buildTimeline(o: TimelineInput): TimelineStep[] {
  const at = resolvedStamps(o);
  const cancelled = o.cancelled || o.status === 'CANCELLED';
  const rank = progressRank(o);
  const steps: TimelineStep[] = [];
  let currentSet = false;
  for (const def of STEP_DEFS) {
    const time = at[def.key];
    if (def.key === 'placed') {
      steps.push({ key: def.key, label: def.label, at: time, state: 'done', color: STEP_COLOR[def.key] });
    } else if (cancelled) {
      if (time) steps.push({ key: def.key, label: def.label, at: time, state: 'done', color: STEP_COLOR[def.key] });
    } else if (def.rank <= rank) {
      steps.push({ key: def.key, label: def.label, at: time, state: 'done', color: STEP_COLOR[def.key] });
    } else {
      steps.push({ key: def.key, label: def.label, at: null, state: currentSet ? 'pending' : 'current', color: currentSet ? Colors.slate : STEP_COLOR[def.key] });
      currentSet = true;
    }
  }
  if (cancelled) steps.push({ key: 'cancelled', label: 'Cancelled', at: at.cancelled, state: 'failed', color: Colors.danger });
  return steps;
}

/** The five steps shown on the pack header. */
export const PROGRESS_FIVE = [
  { key: 'accepted', label: 'Accepted', rank: 1 },
  { key: 'packed', label: 'Packed', rank: 2 },
  { key: 'ready', label: 'Ready', rank: 3 },
  { key: 'pickedUp', label: 'Picked up', rank: 5 },
  { key: 'delivered', label: 'Delivered', rank: 6 },
] as const;

export interface ProgressStep {
  key: (typeof PROGRESS_FIVE)[number]['key'];
  label: string;
  at: number | null;
  state: 'done' | 'current' | 'pending';
}

export function progressFive(o: TimelineInput): ProgressStep[] {
  const at = resolvedStamps(o);
  const rank = progressRank(o);
  let currentSet = false;
  return PROGRESS_FIVE.map(def => {
    const done = rank >= def.rank;
    const state: ProgressStep['state'] = done ? 'done' : !currentSet ? 'current' : 'pending';
    if (!done) currentSet = true;
    return { key: def.key, label: def.label, at: done ? at[def.key] : null, state };
  });
}

// ── Dispatch ─────────────────────────────────────────────────────────────────

export interface DispatchView {
  title: string;
  detail: string;
  icon: string;
  color: string;
  bg: string;
  /** True while the card shows a quiet "waiting" spinner. */
  waiting: boolean;
}

function cap(s: string | undefined): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

type DispatchInput = Pick<Order, 'status'> & { dispatch?: Order['dispatch']; rider?: Order['rider'] };

/** Text for the dispatch status card, driven by `dispatch.state`. Falls back to the order status when the server sent none. */
export function dispatchView(o: DispatchInput): DispatchView {
  const state =
    o.dispatch?.state ??
    (o.status === 'OUT_FOR_DELIVERY' || o.status === 'DELIVERED' ? 'PICKED_UP' : o.status === 'READY_FOR_PICKUP' ? 'FINDING_RIDER' : 'NOT_STARTED');
  const name = cap(o.rider?.firstName);
  const vehicle = cap(o.rider?.vehicle);
  const who = [name, vehicle].filter(Boolean).join(' · ');
  switch (state) {
    case 'FINDING_RIDER':
      return { title: 'Finding a rider...', detail: 'Keep the parcel ready. Show the pickup code when a rider arrives.', icon: 'search', color: Colors.teal, bg: Colors.tealLight, waiting: true };
    case 'RIDER_ASSIGNED':
      return { title: who ? `Rider assigned: ${who}` : 'Rider assigned', detail: 'On the way to your store.', icon: 'bicycle', color: Colors.primary, bg: Colors.primaryLight, waiting: false };
    case 'RIDER_AT_STORE':
      return { title: 'Rider is at the store', detail: who ? `${who}. Match the parcel reference and show the pickup code.` : 'Match the parcel reference and show the pickup code.', icon: 'storefront', color: Colors.primary, bg: Colors.primaryLight, waiting: false };
    case 'PICKED_UP':
      return { title: 'Picked up', detail: name ? `${name} has the parcel. Nothing more to do.` : 'The parcel is with the rider. Nothing more to do.', icon: 'checkmark-circle', color: Colors.success, bg: Colors.successLight, waiting: false };
    case 'EXHAUSTED':
      return { title: 'No rider found yet', detail: 'GlowVai is still looking. Keep the parcel ready, or contact support if it waits long.', icon: 'alert-circle', color: Colors.slate, bg: Colors.slateLight, waiting: false };
    default:
      return { title: 'Waiting for GlowVai', detail: 'Dispatch starts once the order is ready for pickup.', icon: 'time', color: Colors.slate, bg: Colors.slateLight, waiting: true };
  }
}

// ── Small formatters ─────────────────────────────────────────────────────────

/** Indian grouping, no decimals, independent of the device locale: "₹1,23,456". */
export function formatRupees(value: number | null | undefined): string {
  const n = Math.round(Number(value) || 0);
  const s = String(Math.abs(n));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3;
  return `${n < 0 ? '-' : ''}₹${grouped}`;
}

/** "₹1,200" style without the prefix (for tables). */
export function formatGrouped(value: number | null | undefined): string {
  return formatRupees(value).replace(/^(-?)₹/, '$1');
}

// ── Defensive view helpers (every new field is optional) ─────────────────────

type CustomerInput = Pick<Order, 'customerFirstName'> & { customer?: Order['customer']; distanceKm?: Order['distanceKm'] };

/** "Indiranagar · 560038 · 2.4 km". Empty string when the server sent no area. */
export function customerAreaLine(o: CustomerInput): string {
  const km = typeof o.distanceKm === 'number' && Number.isFinite(o.distanceKm) && o.distanceKm > 0 ? `${o.distanceKm.toFixed(1)} km` : '';
  return [o.customer?.area, o.customer?.pincode, km].filter(Boolean).join(' · ');
}

type EarningsInput = Pick<Order, 'itemsValue'> & { earnings?: Order['earnings'] };

export interface EarningsView {
  label: string;
  value: string;
  /** True when this is a real net figure, false when it is only the order value. */
  isNet: boolean;
  note: string;
}

/** Estimated earnings: net when the server sent it, else value less commission, else just the order value. */
export function earningsView(o: EarningsInput): EarningsView {
  const e = o.earnings;
  const value = e?.orderValue ?? o.itemsValue;
  if (typeof e?.net === 'number') {
    return { label: 'Estimated earnings', value: formatRupees(e.net), isNet: true, note: e.commissionPct != null ? `After ${e.commissionPct}% GlowVai commission` : 'After GlowVai commission' };
  }
  if (typeof e?.commissionPct === 'number') {
    return { label: 'Estimated earnings', value: formatRupees(value * (1 - e.commissionPct / 100)), isNet: true, note: `After ${e.commissionPct}% GlowVai commission` };
  }
  return { label: 'Order value', value: formatRupees(value), isNet: false, note: 'Your earnings are shown once GlowVai confirms the commission.' };
}
