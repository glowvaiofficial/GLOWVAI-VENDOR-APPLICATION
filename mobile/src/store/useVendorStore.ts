/**
 * GlowVai Vendor App: shared state for orders and inventory.
 *
 * Orders arrive only from GET /api/vendor/orders (the VendorOrder projection, see
 * docs/VENDOR_API.md) and are written here by the polling controller in
 * src/features/orders/sync.ts and by accept / decline / packed results.
 * Inventory arrives from GET /api/vendor/inventory (src/features/catalog/inventory.ts).
 *
 * Privacy (PRD 3.3, 9.1): normalizeOrder keeps an allow-list of fields, so a customer's phone,
 * address, location, email or payment ids never reach the UI even if a server sent them.
 * The customer's first name is kept only on orders this store has accepted.
 */
import { create } from 'zustand';
import { inventoryKey, type CatalogVariant, type InventoryRecord } from '../services/vendorApi/inventory';
import type { SubstitutionPreference, TimelineEvent, TimelineStage, UnfillableOrder } from '../services/vendorApi/orders';

// ── Orders ───────────────────────────────────────────────────────────────────

import { normalizeOrder, type Order, type OrderItem } from './orderModel';
export { normalizeOrder };
export type { Order, OrderItem, PaymentMethod, DispatchState, OrderStamps } from './orderModel';

export interface OrdersPageInput {
  offers: unknown[];
  orders: unknown[];
  removed: string[];
  full: boolean;
}

export type SyncState = 'idle' | 'loading' | 'ready' | 'error';

export interface OrdersSyncStatus {
  state: SyncState;
  /** True once one load has succeeded since sign-in. */
  hasLoaded: boolean;
  /** Friendly copy for the last failed refresh; the last good list is kept. */
  error: string | null;
  lastSyncedAt: number;
}

// ── Inventory ────────────────────────────────────────────────────────────────

export interface InventoryStatus {
  state: SyncState;
  hasLoaded: boolean;
  error: string | null;
  loadedAt: number;
}

// ── Legacy profile (onboarding still writes it; screens read useVendorMe instead) ──

export interface VendorProfile {
  vendorId: string;
  name: string;
  storeId: string;
  phone: string;
  email?: string;
  isOnline: boolean;
  shopName?: string;
  city?: string;
  [key: string]: unknown;
}

// ── Store ────────────────────────────────────────────────────────────────────

interface VendorStore {
  orders: Order[];
  ordersSync: OrdersSyncStatus;
  /** Offers this store declined or closed out this session. They are not offered again. */
  dismissedOffers: Record<string, true>;
  applyOrdersPage: (page: OrdersPageInput) => void;
  upsertOrder: (order: Order) => void;
  removeOrders: (orderIds: string[]) => void;
  dismissOffer: (orderId: string) => void;
  /** Waiting orders in the store's area that it cannot fill from its own stock (a snapshot from the last poll). */
  unfillable: UnfillableOrder[];
  setUnfillable: (list: UnfillableOrder[]) => void;
  /** Drops open offers (the store went offline, so it is no longer offered anything). */
  clearOffers: () => void;
  setOrdersSync: (patch: Partial<OrdersSyncStatus>) => void;

  inventory: Record<string, InventoryRecord>;
  inventoryStatus: InventoryStatus;
  replaceInventory: (records: InventoryRecord[]) => void;
  mergeInventory: (records: InventoryRecord[]) => void;
  /** Catalogue variants of the store's products (read-only), keyed by product id. */
  variantCatalogue: Record<string, CatalogVariant[]>;
  setVariantCatalogue: (v: Record<string, CatalogVariant[]>) => void;
  setInventoryStatus: (patch: Partial<InventoryStatus>) => void;

  /** True when the last presence heartbeat failed (GlowVai may stop sending offers). */
  heartbeatFailed: boolean;
  setHeartbeatFailed: (v: boolean) => void;

  vendor: VendorProfile | null;
  setVendor: (v: VendorProfile) => void;

  /** Clears everything (sign-out). */
  reset: () => void;
}

const initialSync: OrdersSyncStatus = { state: 'idle', hasLoaded: false, error: null, lastSyncedAt: 0 };
const initialInventory: InventoryStatus = { state: 'idle', hasLoaded: false, error: null, loadedAt: 0 };

function byId(list: Order[]): Map<string, Order> {
  return new Map(list.map(o => [o.orderId, o]));
}

/** The newer of two copies of an order (polls overlap by 5 seconds, so an older copy can arrive late). */
function newer(current: Order | undefined, incoming: Order): Order {
  if (!current) return incoming;
  if (incoming.updatedAt && current.updatedAt && incoming.updatedAt < current.updatedAt) return current;
  return incoming;
}

const useVendorStore = create<VendorStore>((set) => ({
  orders: [],
  ordersSync: initialSync,
  dismissedOffers: {},
  unfillable: [],
  setUnfillable: (list) => set({ unfillable: list }),

  applyOrdersPage: (page) =>
    set((s) => {
      const incoming = [...page.orders, ...page.offers]
        .map(normalizeOrder)
        .filter(o => !!o.orderId && !(o.isOffer && s.dismissedOffers[o.orderId]));
      if (page.full) {
        const map = new Map<string, Order>();
        // Own orders win over an offer copy of the same order.
        for (const o of incoming) if (!map.has(o.orderId) || !o.isOffer) map.set(o.orderId, o);
        return { orders: [...map.values()] };
      }
      const map = byId(s.orders);
      for (const o of incoming) map.set(o.orderId, newer(map.get(o.orderId), o));
      // "removed": the server says the order is neither this store's nor offered to it any more.
      for (const id of page.removed || []) map.delete(id);
      return { orders: [...map.values()] };
    }),

  upsertOrder: (order) =>
    set((s) => {
      if (!order.orderId) return {};
      const map = byId(s.orders);
      map.set(order.orderId, newer(map.get(order.orderId), order));
      return { orders: [...map.values()] };
    }),

  removeOrders: (ids) =>
    set((s) => {
      const drop = new Set(ids);
      return { orders: s.orders.filter(o => !drop.has(o.orderId)) };
    }),

  dismissOffer: (orderId) =>
    set((s) => ({
      dismissedOffers: { ...s.dismissedOffers, [orderId]: true },
      orders: s.orders.filter(o => !(o.orderId === orderId && o.isOffer)),
    })),

  clearOffers: () => set((s) => ({ orders: s.orders.filter(o => !o.isOffer) })),

  setOrdersSync: (patch) => set((s) => ({ ordersSync: { ...s.ordersSync, ...patch } })),

  inventory: {},
  inventoryStatus: initialInventory,
  replaceInventory: (records) =>
    set({ inventory: Object.fromEntries((records ?? []).filter(r => !!r && !!r.productId).map(r => [inventoryKey(r.productId, r.variantId), r])) }),
  mergeInventory: (records) =>
    set((s) => ({ inventory: { ...s.inventory, ...Object.fromEntries(records.map(r => [inventoryKey(r.productId, r.variantId), r])) } })),
  variantCatalogue: {},
  setVariantCatalogue: (variantCatalogue) => set({ variantCatalogue }),
  setInventoryStatus: (patch) => set((s) => ({ inventoryStatus: { ...s.inventoryStatus, ...patch } })),

  heartbeatFailed: false,
  setHeartbeatFailed: (heartbeatFailed) => set({ heartbeatFailed }),

  vendor: null,
  setVendor: (vendor) => set((s) => ({ vendor: { ...(s.vendor || {}), ...vendor } })),

  reset: () =>
    set({
      orders: [],
      ordersSync: initialSync,
      dismissedOffers: {},
      unfillable: [],
      inventory: {},
      variantCatalogue: {},
      inventoryStatus: initialInventory,
      heartbeatFailed: false,
      vendor: null,
    }),
}));

export default useVendorStore;
