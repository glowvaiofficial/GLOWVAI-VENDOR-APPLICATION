/**
 * Orders: four tabs (Offers, Preparing, Packed, Completed) as a segmented control with count pills,
 * a FlatList of memoised order cards, skeletons, empty and error states, pull to refresh.
 * Completed holds out for delivery, delivered and cancelled orders (the chip tells them apart).
 * Orders come from the shared list kept current by src/features/orders/sync.ts.
 * File: mobile/app/(vendor)/orders.tsx
 */
import { useConnectionStatus } from '../../src/services/connection';
import { loadFailureCopy } from '../../src/services/failureCopy';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Colors, Spacing } from '../../src/theme/tokens';
import { FontFamily } from '../../src/theme/typography';
import type { Order } from '../../src/store/useVendorStore';
import ScreenShell from '../../src/components/ScreenShell';
import { SyncNotice, refreshOrdersNow, useOrdersDemand, useOrdersSync } from '../../src/features/orders';
import OrderCard from '../../src/features/orders/OrderCard';
import UnfillableNotice from '../../src/features/orders/UnfillableNotice';
import { ORDER_TAB_LIST, tabCounts, tabOf, type OrderTab } from '../../src/features/orders/stateStyle';
import { SkeletonCards } from '../../src/ui';
import { StateView } from '../../src/ui/orderKit';

type DateKey = 'today' | 'week' | 'all';
const DATE_RANGES: { key: DateKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'all', label: 'All' },
];

const EMPTY_COPY: Record<OrderTab, { title: string; sub: string; icon: keyof typeof Ionicons.glyphMap }> = {
  offers: { title: 'No new offers', sub: 'Offers appear here while your store is online and this app is open.', icon: 'notifications-outline' },
  preparing: { title: 'Nothing to pack', sub: 'Orders you accept appear here until they are packed.', icon: 'basket-outline' },
  packed: { title: 'No packed orders waiting', sub: 'Packed orders wait here until a GlowVai rider picks them up.', icon: 'cube-outline' },
  completed: { title: 'No completed orders yet', sub: 'Orders that are out for delivery, delivered or cancelled appear here.', icon: 'checkmark-done-outline' },
};

function inRange(ts: number, range: DateKey, now: number) {
  if (range === 'all') return true;
  if (!ts) return false;
  if (range === 'week') return ts >= now - 7 * 86_400_000;
  const d = new Date(now);
  return ts >= new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export default function OrdersScreen() {
  const router = useRouter();
  const conn = useConnectionStatus();
  const params = useLocalSearchParams<{ tab?: string }>();
  useOrdersDemand();
  const feed = useOrdersSync();
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<OrderTab | null>(null);
  const [query, setQuery] = useState('');
  const [range, setRange] = useState<DateKey>('week');
  const [now, setNow] = useState(() => Date.now());

  const requested = ORDER_TAB_LIST.find(t => t.key === params.tab)?.key ?? null;

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.title = 'Orders | GlowVai Vendor';
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (requested) setTab(requested);
  }, [requested]);

  const counts = useMemo(() => tabCounts(feed.orders), [feed.orders]);
  const byTab = useMemo(() => {
    const g: Record<OrderTab, Order[]> = { offers: [], preparing: [], packed: [], completed: [] };
    for (const o of feed.orders) {
      const t = tabOf(o);
      if (t) g[t].push(o);
    }
    (['offers', 'preparing', 'packed'] as OrderTab[]).forEach(k => g[k].sort((a, b) => a.placedAt - b.placedAt));
    g.completed.sort((a, b) => (b.updatedAt || b.placedAt) - (a.updatedAt || a.placedAt));
    return g;
  }, [feed.orders]);

  // Open on the most urgent tab that has orders, once.
  useEffect(() => {
    if (tab || !feed.hasLoaded) return;
    setTab((['offers', 'preparing', 'packed'] as OrderTab[]).find(k => counts[k] > 0) ?? 'offers');
  }, [tab, feed.hasLoaded, counts]);

  const active: OrderTab = tab ?? 'offers';
  const q = query.trim().toLowerCase().replace(/^#/, '');
  const rows = useMemo(() => {
    let list = byTab[active];
    if (active === 'completed') list = list.filter(o => inRange(o.placedAt, range, now));
    if (q) list = list.filter(o => o.reference.toLowerCase().includes(q) || o.orderId.toLowerCase().includes(q));
    return list;
  }, [byTab, active, range, now, q]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshOrdersNow();
    setRefreshing(false);
  }, []);
  const onOpen = useCallback((o: Order) => router.push({ pathname: '/(vendor)/order-detail', params: { orderId: o.orderId } } as never), [router]);
  const onPack = useCallback((o: Order) => router.push({ pathname: '/(vendor)/pack-order', params: { orderId: o.orderId } } as never), [router]);
  const onShowCode = useCallback((o: Order) => router.push({ pathname: '/(vendor)/ready-pickup', params: { orderId: o.orderId } } as never), [router]);

  const empty = () => {
    if (!feed.hasLoaded && feed.state === 'error') {
      return <StateView kind="empty" icon="cloud-offline-outline" title={loadFailureCopy(conn, 'your orders', false).title} message={loadFailureCopy(conn, 'your orders', false, feed.error || undefined).body} actionLabel="Retry" onAction={feed.retry} />;
    }
    if (!feed.hasLoaded) return <SkeletonCards count={3} />;
    if (q) {
      return <StateView kind="empty" icon="search-outline" title={`No order matches "${query.trim()}"`} message="Check the order reference and try again." actionLabel="Clear search" onAction={() => setQuery('')} />;
    }
    if (active === 'completed' && range !== 'all' && byTab.completed.length > 0) {
      return <StateView kind="empty" icon="calendar-outline" title="No orders in this period" message="Try a longer date range." actionLabel="Show all" onAction={() => setRange('all')} />;
    }
    const copy = EMPTY_COPY[active];
    return <StateView kind="empty" icon={copy.icon} title={copy.title} message={copy.sub} />;
  };

  const header = (
    <View style={s.head}>
      <View style={s.segment} accessibilityRole="tablist">
        {ORDER_TAB_LIST.map(t => {
          const on = t.key === active;
          const n = counts[t.key];
          const pill = feed.hasLoaded && n > 0 && t.key !== 'completed';
          return (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={pill ? `${t.label}, ${n}` : t.label}
              style={[s.seg, on && s.segOn]}
            >
              <Text style={[s.segText, on && s.segTextOn]} numberOfLines={1}>{t.label}</Text>
              {pill ? (
                <View style={[s.pill, on && s.pillOn]}>
                  <Text style={[s.pillText, on && s.pillTextOn]}>{n}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View style={s.search}>
        <Ionicons name="search" size={18} color={Colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search order reference"
          placeholderTextColor={Colors.textSubtle}
          autoCapitalize="characters"
          autoCorrect={false}
          accessibilityLabel="Search by order reference"
          style={s.searchInput}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search" style={s.clear}>
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {active === 'completed' ? (
        <View style={s.range} accessibilityRole="radiogroup" accessibilityLabel="Date range">
          {DATE_RANGES.map(r => (
            <Pressable key={r.key} onPress={() => setRange(r.key)} accessibilityRole="radio" accessibilityState={{ checked: r.key === range }} style={[s.rangeItem, r.key === range && s.rangeOn]}>
              <Text style={[s.rangeText, r.key === range && s.rangeTextOn]}>{r.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <SyncNotice />
      {active === 'offers' ? <UnfillableNotice /> : null}
    </View>
  );

  return (
    <ScreenShell header={{ title: 'Orders', showBell: true }} scroll={false} backgroundColor={Colors.surface}>
      <FlatList
        data={rows}
        keyExtractor={o => o.orderId}
        renderItem={({ item }) => <OrderCard order={item} now={now} onOpen={onOpen} onPack={onPack} onShowCode={onShowCode} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ItemSeparatorComponent={Sep}
        contentContainerStyle={s.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} colors={[Colors.primary]} />}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        windowSize={7}
      />
    </ScreenShell>
  );
}

const Sep = () => <View style={{ height: Spacing.md }} />;

const s = StyleSheet.create({
  list: { padding: Spacing.lg, paddingBottom: Spacing.xxl, flexGrow: 1 },
  head: { gap: Spacing.md, marginBottom: Spacing.md },
  segment: { flexDirection: 'row', backgroundColor: Colors.border, borderRadius: 12, padding: 3 },
  seg: { flex: 1, minHeight: 44, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 2 },
  segOn: { backgroundColor: Colors.card },
  segText: { flexShrink: 1, fontFamily: FontFamily.medium, fontSize: 13, color: Colors.textSecondary },
  segTextOn: { fontFamily: FontFamily.bold, color: Colors.primary },
  pill: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: Colors.card, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: Colors.primary },
  pillText: { fontFamily: FontFamily.bold, fontSize: 12, lineHeight: 16, color: Colors.primary, fontVariant: ['tabular-nums'] },
  pillTextOn: { color: Colors.textOnPrimary },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 48, paddingLeft: Spacing.md, borderRadius: 12, borderWidth: 1, borderColor: Colors.inputBorder, backgroundColor: Colors.card },
  searchInput: { flex: 1, minHeight: 46, fontFamily: FontFamily.regular, fontSize: 15, color: Colors.textPrimary, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  range: { flexDirection: 'row', backgroundColor: Colors.border, borderRadius: 12, padding: 3 },
  rangeItem: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rangeOn: { backgroundColor: Colors.card },
  rangeText: { fontFamily: FontFamily.medium, fontSize: 14, color: Colors.textSecondary },
  rangeTextOn: { fontFamily: FontFamily.bold, color: Colors.textPrimary },
});
