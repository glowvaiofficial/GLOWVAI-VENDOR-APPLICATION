/**
 * Store Command Center (PRD screen 09): is the store taking orders, and what needs doing now.
 *
 * - Online / offline comes from GlowVai (GET /api/vendor/me) and changes only after
 *   POST /api/vendor/status confirms. A paused store is told that GlowVai paused new offers.
 * - Offer, preparing and packed counts, today's orders and items value come from the real
 *   order list (src/features/orders/sync.ts). Low stock comes from the store's inventory.
 * - No earnings figure: the app does not know GlowVai's fees, so it says when earnings appear.
 * File: mobile/app/(vendor)/home.tsx
 */
import { useConnectionStatus } from '../../src/services/connection';
import { loadFailureCopy } from '../../src/services/failureCopy';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, Modal, Platform, RefreshControl, StyleSheet, TextInput, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Spacing, BorderRadii } from '../../src/theme/tokens';
import { FontFamily } from '../../src/theme/typography';
import type { Order } from '../../src/store/useVendorStore';
import useVendorStore from '../../src/store/useVendorStore';
import { accountApi, loadVendorMe, updateVendorMe, useVendorMe } from '../../src/services/vendorApi/account';
import { VendorApiError, friendlyError } from '../../src/services/vendorApi/http';
import ScreenShell from '../../src/components/ScreenShell';
import {
  OrderCard,
  SyncNotice,
  bucketOf,
  formatAgo,
  formatINR,
  isToday,
  noteStatusWritten,
  refreshOrdersNow,
  useOrdersDemand,
  useOrdersSync,
  withTimeout,
} from '../../src/features/orders';
import { Card, PrimaryButton, SecondaryButton, StateView, orderText as ui } from '../../src/ui/orderKit';
import { OFFLINE_REASON_MAX, offlineReasonError, offlineReasonValue } from '../../src/services/vendorApi/vendorGapRules';
import { LOW_STOCK_LEVEL, useInventory } from '../../src/features/catalog/inventory';

type Pending = null | 'online' | 'offline';

export default function StoreCommandCenter() {
  const router = useRouter();
  const conn = useConnectionStatus();
  const { width } = useWindowDimensions();
  const isExpanded = width >= 1024;

  useOrdersDemand();
  const sync = useOrdersSync();
  const { me, error: meError, refresh: refreshMe } = useVendorMe();
  const heartbeatFailed = useVendorStore(s => s.heartbeatFailed);
  const { inventory, status: invStatus, reload: reloadInventory } = useInventory();

  const [now, setNow] = useState(() => Date.now());
  const [pending, setPending] = useState<Pending>(null);
  const [toggleError, setToggleError] = useState('');
  const [confirmOffline, setConfirmOffline] = useState(false);
  const [offlineReason, setOfflineReason] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Home · GlowVai Seller';
    }
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const vendor = me?.vendor;
  const app = vendor?.application;
  const paused = vendor?.state === 'APPROVED_PAUSED';
  const canOperate = !!vendor?.canOperate;
  const isOnline = !!vendor?.isOnline && canOperate;

  // ── Availability ───────────────────────────────────────────────────────────
  const setOnline = async (next: boolean, reason?: string) => {
    setConfirmOffline(false);
    setPending(next ? 'online' : 'offline');
    setToggleError('');
    try {
      const res = await withTimeout(accountApi.setOnline(next, reason), 20_000);
      const confirmed = res.isOnline === next;
      updateVendorMe({ isOnline: !!res.isOnline, lastSeenAt: res.lastSeenAt ?? Date.now() });
      noteStatusWritten();
      if (!confirmed) {
        setToggleError(next ? 'GlowVai did not put your store online. Try again.' : 'GlowVai did not take your store offline. Try again.');
      }
    } catch (err) {
      const timedOut = err instanceof Error && err.name === 'TimeoutError';
      setToggleError(timedOut ? 'GlowVai did not answer in time. Check your internet and try again.' : friendlyError(err));
      if (err instanceof VendorApiError && err.code === 'NOT_APPROVED') void loadVendorMe(true).catch(() => {});
    } finally {
      setPending(null);
    }
  };

  const status = (() => {
    if (!vendor) {
      return meError
        ? { title: 'Store status not loaded', sub: meError, tone: 'danger' as const }
        : { title: 'Checking store status', sub: 'One moment.', tone: 'neutral' as const };
    }
    if (paused) {
      return {
        title: 'New offers paused by GlowVai',
        sub: 'GlowVai has paused new order offers for your store. You can still finish the orders you have and update your stock.',
        tone: 'warning' as const,
      };
    }
    if (!canOperate) {
      return { title: 'Temporarily unavailable.', sub: 'Your store cannot take orders right now. Contact GlowVai support.', tone: 'warning' as const };
    }
    if (pending === 'online') return { title: 'Going online...', sub: 'Checking with GlowVai that your store can take orders.', tone: 'neutral' as const };
    if (pending === 'offline') return { title: 'Going offline...', sub: 'Stopping new order offers.', tone: 'neutral' as const };
    if (toggleError && !isOnline) return { title: 'Unable to go online.', sub: toggleError, tone: 'danger' as const };
    if (isOnline && heartbeatFailed) {
      return {
        title: 'Temporarily unavailable.',
        sub: 'This phone cannot reach GlowVai, so new offers may stop. We keep trying.',
        tone: 'warning' as const,
      };
    }
    if (isOnline) {
      return { title: 'Online and accepting orders', sub: 'New offers ring while this app is open.', tone: 'online' as const };
    }
    return { title: 'Offline', sub: 'No new offers. You can still finish current orders.', tone: 'neutral' as const };
  })();

  const busy = pending !== null;
  const showToggle = !!vendor && canOperate && !paused;

  // ── Orders ─────────────────────────────────────────────────────────────────
  const groups = useMemo(() => {
    const g = { offers: [] as Order[], preparing: [] as Order[], packed: [] as Order[], todayCount: 0, todayValue: 0, todayDone: 0 };
    for (const o of sync.orders) {
      const b = bucketOf(o);
      if (b === 'offers') g.offers.push(o);
      else if (b === 'preparing') g.preparing.push(o);
      else if (b === 'packed') g.packed.push(o);
      if ((b === 'preparing' || b === 'packed' || b === 'completed') && isToday(o.acceptedAt || o.placedAt, now)) {
        g.todayCount += 1;
        g.todayValue += o.itemsValue;
        if (b === 'completed') g.todayDone += 1;
      }
    }
    const oldestFirst = (a: Order, b: Order) => a.placedAt - b.placedAt;
    g.offers.sort(oldestFirst);
    g.preparing.sort(oldestFirst);
    g.packed.sort(oldestFirst);
    return g;
  }, [sync.orders, now]);

  const nextUp = useMemo(
    () => [
      ...groups.offers.map(o => ({ order: o, action: 'Review' })),
      ...groups.preparing.map(o => ({ order: o, action: 'Pack' })),
      ...groups.packed.map(o => ({ order: o, action: 'Ready' })),
    ].slice(0, 3),
    [groups],
  );

  const totalSkus = useMemo(() => Object.values(inventory).length, [inventory]);
  const lowStock = useMemo(() => Object.values(inventory).filter(r => r.stock <= LOW_STOCK_LEVEL).length, [inventory]);

  const openTab = (tab: string) => router.push({ pathname: '/(vendor)/orders', params: { tab } } as any);
  const openOrder = (o: Order) => router.push({ pathname: '/(vendor)/order-detail', params: { orderId: o.orderId } } as any);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshOrdersNow(), refreshMe(), reloadInventory()]);
    setRefreshing(false);
  };

  const firstLoadFailed = !sync.hasLoaded && sync.state === 'error';
  const loadingOrders = !sync.hasLoaded && !firstLoadFailed;

  return (
    <View style={s.screen}>
      <ScreenShell
        header={{
          store: {
            name: app?.storeName || 'Your store',
            meta: [app?.city, app?.pincode].filter(Boolean).join(' · ') || undefined,
            live: !vendor ? 'unknown' : isOnline ? 'live' : 'offline',
          },
          // A new offer waiting for the vendor is the unread alert.
          unreadBellCount: groups.offers.length,
          showBell: true,
        }}
        backgroundColor={Colors.canvas}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} colors={[Colors.primary]} />}
        contentContainerStyle={s.scroll}
      >
        <View style={s.stack}>
          {/* Availability */}
          <Card style={[s.availability, status.tone === 'online' && s.availabilityOn, status.tone === 'warning' && s.availabilityWarn, status.tone === 'danger' && s.availabilityDanger, status.tone === 'neutral' && s.availabilityOff]}>
            <View style={s.availabilityRow}>
              <View style={[s.dot, dotStyle(status.tone)]} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.availabilityTitle} accessibilityLiveRegion="polite">{status.title}</Text>
                <Text style={s.availabilitySub}>{status.sub}</Text>
              </View>
              {showToggle ? (
                <Toggle on={isOnline} busy={busy} onPress={() => (isOnline ? setConfirmOffline(true) : setOnline(true))} />
              ) : null}
            </View>
            {!vendor && meError ? (
              <View style={s.availabilityActions}>
                <PrimaryButton label="Retry" onPress={() => void refreshMe()} />
              </View>
            ) : null}
            {toggleError && !isOnline && showToggle ? (
              <View style={s.availabilityActions}>
                <PrimaryButton label="Try again" onPress={() => setOnline(true)} busy={pending === 'online'} />
              </View>
            ) : null}
            {toggleError && isOnline ? <Text style={s.inlineError}>{toggleError}</Text> : null}
            {paused ? (
              <Pressable onPress={() => router.push('/(vendor)/support')} accessibilityRole="link" style={s.link}>
                <Text style={s.linkText}>Contact GlowVai support</Text>
              </Pressable>
            ) : null}
          </Card>

          <SyncNotice />

          {firstLoadFailed ? (
            <Card>
              <StateView kind="empty" icon="cloud-offline-outline" title={loadFailureCopy(conn, 'your orders', false).title} message={loadFailureCopy(conn, 'your orders', false, sync.error || undefined).body} actionLabel="Retry" onAction={sync.retry} />
            </Card>
          ) : (
            <>
              {/* What needs doing */}
              {/* Today */}
              <Text style={s.eyebrow}>Today</Text>
              <Card style={s.todayCard}>
                <View style={s.todayCell}>
                  <Text style={s.todayLabel}>Orders</Text>
                  <Text style={s.todayValue}>{loadingOrders ? '–' : groups.todayCount}</Text>
                </View>
                <View style={[s.todayCell, s.todayCellBorder]}>
                  <Text style={s.todayLabel}>Items value</Text>
                  <Text style={s.todayValue} numberOfLines={1} adjustsFontSizeToFit>{loadingOrders ? '–' : formatINR(groups.todayValue)}</Text>
                </View>
                <View style={[s.todayCell, s.todayCellBorder]}>
                  <Text style={s.todayLabel}>Done</Text>
                  <Text style={s.todayValue}>{loadingOrders ? '–' : groups.todayDone}</Text>
                </View>
              </Card>

              {/* What needs doing */}
              <View style={s.tiles}>
                <Tile
                  label="Offers"
                  icon="notifications-outline"
                  count={groups.offers.length}
                  hint={groups.offers.length ? 'Waiting for you' : isOnline ? 'None right now' : 'Go online for offers'}
                  loading={loadingOrders}
                  highlight={groups.offers.length > 0}
                  onPress={() => openTab('offers')}
                />
                <Tile
                  label="Preparing"
                  icon="basket-outline"
                  count={groups.preparing.length}
                  hint={groups.preparing.length ? `Oldest placed ${formatAgo(groups.preparing[0].placedAt, now)}` : 'Nothing to pack'}
                  loading={loadingOrders}
                  onPress={() => openTab('preparing')}
                />
                <Tile
                  label="Packed"
                  icon="cube-outline"
                  count={groups.packed.length}
                  hint={groups.packed.length ? 'Awaiting pickup' : 'None waiting'}
                  loading={loadingOrders}
                  onPress={() => router.push('/(vendor)/ready-pickup')}
                />
                <Tile
                  label="Low stock"
                  icon="alert-circle-outline"
                  count={lowStock}
                  hint={
                    !invStatus.hasLoaded
                      ? invStatus.state === 'error' ? 'Tap to try again' : 'Checking stock'
                      : lowStock === 0 ? 'Nothing running low' : `${LOW_STOCK_LEVEL} or fewer left`
                  }
                  loading={!invStatus.hasLoaded && invStatus.state !== 'error'}
                  progress={invStatus.hasLoaded && totalSkus > 0 ? lowStock / totalSkus : undefined}
                  onPress={() => router.push({ pathname: '/(vendor)/catalog', params: { filter: 'low' } } as any)}
                />
              </View>

              <View style={[s.columns, isExpanded && s.columnsWide]}>
                <View style={[s.column, isExpanded && { flex: 7 }]}>
                  <View style={s.sectionHead}>
                    <Text style={ui.sectionTitle}>Next up</Text>
                    <Pressable onPress={() => router.push('/(vendor)/orders')} accessibilityRole="link" style={s.link}>
                      <Text style={s.linkText}>All orders</Text>
                    </Pressable>
                  </View>
                  {loadingOrders ? (
                    <Card><StateView kind="loading" title="Loading orders" /></Card>
                  ) : nextUp.length === 0 ? (
                    <Card>
                      <View style={s.empty}>
                        <View style={s.emptyIcon}><Ionicons name="checkmark-done-outline" size={26} color={Colors.primary} /></View>
                        <Text style={s.emptyTitle}>Nothing to do right now</Text>
                        <Text style={s.emptySub}>
                          {isOnline
                            ? 'New offers appear here while this app is open.'
                            : paused
                              ? 'New offers are paused. Orders you already have show here.'
                              : 'Your store is offline. Go online to get new offers.'}
                        </Text>
                      </View>
                    </Card>
                  ) : (
                    <View style={s.list}>
                      {nextUp.map(({ order }) => (
                        <OrderCard
                          key={order.orderId}
                          order={order}
                          now={now}
                          onOpen={openOrder}
                          onPack={o => router.push({ pathname: '/(vendor)/pack-order', params: { orderId: o.orderId } } as never)}
                          onShowCode={o => router.push({ pathname: '/(vendor)/ready-pickup', params: { orderId: o.orderId } } as never)}
                        />
                      ))}
                    </View>
                  )}
                </View>

                <View style={[s.column, isExpanded && { flex: 5 }]}>
                  <View style={[ui.card, s.noteCard]}>
                    <Ionicons name="wallet-outline" size={20} color={Colors.textSecondary} />
                    <Text style={s.noteText}>
                      Earnings appear here after GlowVai sets up settlements for your store. Items value is what the items in your orders are worth, not your payout.
                    </Text>
                  </View>
                </View>
              </View>
            </>
          )}

        <Pressable
          onPress={() => router.push('/(vendor)/catalog')}
          accessibilityRole="button"
          accessibilityLabel="Adjust stock"
          testID="home-adjust-stock"
          style={({ pressed }) => [s.fab, pressed && { backgroundColor: Colors.primaryPressed }]}
        >
          <Ionicons name="create-outline" size={18} color={Colors.textOnPrimary} />
          <Text style={s.fabText}>Adjust stock</Text>
        </Pressable>
        </View>
      </ScreenShell>

      {/* Going offline: one confirmation so the switch is not flipped by accident. */}
      <Modal visible={confirmOffline} transparent animationType="fade" onRequestClose={() => setConfirmOffline(false)}>
        <View style={s.overlay}>
          <View style={s.dialog} accessibilityViewIsModal>
            <Text style={s.dialogTitle}>Go offline?</Text>
            <Text style={s.dialogSub}>You will stop getting new offers. Orders you already accepted stay open and you can finish them.</Text>
            <TextInput
              value={offlineReason}
              onChangeText={t => setOfflineReason(t.slice(0, OFFLINE_REASON_MAX))}
              placeholder="Why? For example, closed for stock count (optional)"
              placeholderTextColor={Colors.textSubtle}
              accessibilityLabel="Reason for going offline, optional"
              maxLength={OFFLINE_REASON_MAX}
              style={s.reasonInput}
            />
            {offlineReasonError(offlineReason) ? <Text style={s.reasonError}>{offlineReasonError(offlineReason)}</Text> : null}
            <View style={s.dialogActions}>
              <SecondaryButton label="Stay online" onPress={() => setConfirmOffline(false)} style={{ flex: 1 }} />
              <PrimaryButton
                label="Go offline"
                disabled={!!offlineReasonError(offlineReason)}
                onPress={() => {
                  const reason = offlineReasonValue(offlineReason);
                  setOfflineReason('');
                  void setOnline(false, reason);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function dotStyle(tone: 'online' | 'warning' | 'danger' | 'neutral') {
  if (tone === 'online') return { backgroundColor: Colors.success };
  if (tone === 'warning') return { backgroundColor: Colors.warning };
  if (tone === 'danger') return { backgroundColor: Colors.danger };
  return { backgroundColor: Colors.textMuted };
}

function Toggle({ on, busy, onPress }: { on: boolean; busy: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="switch"
      accessibilityLabel="Store online"
      accessibilityState={{ checked: on, busy, disabled: busy }}
      hitSlop={8}
      style={[s.toggle, on ? s.toggleOn : s.toggleOff, busy && { opacity: 0.6 }]}
    >
      <View style={[s.knob, on ? s.knobOn : s.knobOff]} />
    </Pressable>
  );
}

function Tile({
  label, icon, count, hint, onPress, loading, highlight, progress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  count: number;
  hint: string;
  onPress: () => void;
  loading?: boolean;
  highlight?: boolean;
  progress?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${loading ? 'loading' : count}. ${hint}`}
      style={({ pressed }) => [ui.card, s.tile, highlight && s.tileHighlight, pressed && { backgroundColor: Colors.surface }]}
    >
      <View style={s.tileTop}>
        <View style={[s.tileIcon, highlight && { backgroundColor: Colors.card }]}>
          <Ionicons name={icon} size={16} color={highlight ? Colors.primary : Colors.textSecondary} />
        </View>
        <Text style={s.tileLabel} numberOfLines={1}>{label}</Text>
      </View>
      <Text style={[s.tileCount, highlight && { color: Colors.primary }]}>{loading ? '–' : count}</Text>
      <Text style={s.tileHint} numberOfLines={2}>{loading ? 'Loading' : hint}</Text>
      {progress !== undefined ? (
        <View style={s.track}><View style={[s.fill, { width: `${Math.max(count > 0 ? 6 : 0, Math.min(100, Math.round(progress * 100)))}%` }]} /></View>
      ) : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.canvas },
  scroll: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.xl },
  stack: { gap: Spacing.lg },

  availability: { padding: Spacing.lg },
  availabilityOn: { borderColor: Colors.successBorder, backgroundColor: Colors.successLight },
  availabilityOff: { borderColor: Colors.borderStrong, backgroundColor: Colors.surface },
  availabilityWarn: { borderColor: Colors.warningBorder, backgroundColor: Colors.warningLight },
  availabilityDanger: { borderColor: Colors.dangerBorder, backgroundColor: Colors.dangerLight },
  availabilityRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  availabilityActions: { marginTop: Spacing.md },
  dot: { width: 12, height: 12, borderRadius: 6 },
  availabilityTitle: { fontFamily: FontFamily.bold, fontSize: 17, lineHeight: 24, letterSpacing: -0.2, color: Colors.textPrimary },
  availabilitySub: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20, color: Colors.textSecondary, marginTop: 2 },
  inlineError: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, color: Colors.dangerText, marginTop: Spacing.sm },

  toggle: { width: 56, height: 32, borderRadius: BorderRadii.pill, justifyContent: 'center', paddingHorizontal: 3 },
  toggleOn: { backgroundColor: Colors.success },
  toggleOff: { backgroundColor: Colors.borderStrong },
  knob: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.card,
  },
  knobOn: { alignSelf: 'flex-end' },
  knobOff: { alignSelf: 'flex-start' },

  eyebrow: { fontFamily: FontFamily.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.8, textTransform: 'uppercase', color: Colors.textMuted, marginBottom: -Spacing.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  tile: { flexBasis: '47%', flexGrow: 1, minWidth: 0, padding: Spacing.md, gap: 2, minHeight: 116 },
  tileIcon: { width: 28, height: 28, borderRadius: 8, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: Colors.border, marginTop: 6, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: Colors.primary },
  tileHighlight: { borderColor: Colors.primaryBorder, backgroundColor: Colors.primaryLight },
  tileTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tileLabel: { flexShrink: 1, fontFamily: FontFamily.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.6, textTransform: 'uppercase', color: Colors.textMuted },
  tileCount: { fontFamily: FontFamily.bold, fontSize: 28, lineHeight: 36, color: Colors.textPrimary, fontVariant: ['tabular-nums'], marginTop: 4 },
  tileHint: { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 16, color: Colors.textMuted },

  columns: { gap: Spacing.lg },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { gap: Spacing.sm, minWidth: 0 },
  list: { gap: Spacing.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionHeadPlain: { paddingVertical: 12 },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingRight: Spacing.md },
  linkText: { fontFamily: FontFamily.semibold, fontSize: 14, color: Colors.primary },

  empty: { alignItems: 'center', gap: 6, paddingVertical: Spacing.lg },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  emptyTitle: { fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 22, color: Colors.textPrimary, textAlign: 'center' },
  emptySub: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20, color: Colors.textSecondary, textAlign: 'center', maxWidth: 320 },

  todayCard: { flexDirection: 'row', padding: 0 },
  todayCell: { flex: 1, minWidth: 0, padding: Spacing.md, gap: 2 },
  todayCellBorder: { borderLeftWidth: 1, borderLeftColor: Colors.border },
  todayLabel: { fontFamily: FontFamily.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.6, textTransform: 'uppercase', color: Colors.textMuted },
  todayValue: { fontFamily: FontFamily.bold, fontSize: 20, lineHeight: 26, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },

  stockCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginTop: Spacing.xs },
  stockIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center' },
  stockTitle: { fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 21, color: Colors.textPrimary },

  fab: {
    alignSelf: 'flex-end',
    marginTop: Spacing.sm,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadii.pill,
    backgroundColor: Colors.primary,
    shadowColor: Colors.textPrimary,
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  fabText: { fontFamily: FontFamily.semibold, fontSize: 15, color: Colors.textOnPrimary },

  noteCard: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, marginTop: Spacing.xs, backgroundColor: Colors.surface, shadowOpacity: 0, elevation: 0 },
  noteText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 19, color: Colors.textSecondary },

  overlay: { flex: 1, backgroundColor: Colors.overlay, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  dialog: { width: '100%', maxWidth: 440, backgroundColor: Colors.card, borderRadius: 16, padding: Spacing.xl, gap: Spacing.md },
  dialogTitle: { fontFamily: FontFamily.bold, fontSize: 19, lineHeight: 26, color: Colors.textPrimary },
  dialogSub: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20, color: Colors.textSecondary },
  reasonInput: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 10,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.card,
    fontFamily: FontFamily.regular,
    fontSize: 15,
    color: Colors.textPrimary,
  },
  reasonError: { fontFamily: FontFamily.regular, fontSize: 13, color: Colors.dangerText },
  dialogActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
});
