/**
 * Pack order. Header: five-step progress with times and a pack-by timer (green over 5 min, blue 5 to 2, red under 2 or overdue).
 * A checklist of every item (56 px tick target, thumbnail, quantity, "Report an issue" per item).
 * "Mark packed" is enabled when every item is ticked; it sends the ticked product ids to GlowVai
 * (POST /orders/{id}/packed) and the order shows as packed only after GlowVai confirms.
 * Ticks are kept on this phone until then.
 * File: mobile/app/(vendor)/pack-order.tsx
 */
import { isPackedOrLater, orderReached } from '../../src/features/orders/confirmAfterDrop';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, Spacing } from '../../src/theme/tokens';
import { FontFamily } from '../../src/theme/typography';
import useVendorStore, { normalizeOrder, type OrderItem } from '../../src/store/useVendorStore';
import { ordersApi } from '../../src/services/vendorApi/orders';
import { VendorApiError, friendlyError } from '../../src/services/vendorApi/http';
import { soundService } from '../../src/services/sound';
import ScreenShell from '../../src/components/ScreenShell';
import { refreshOrdersNow, useOrder, withTimeout } from '../../src/features/orders';
import { Button, Card } from '../../src/ui';
import { Banner, FiveStepProgress, StateView, Thumb, orderText, useNow } from '../../src/ui/orderKit';
import { orderHeader } from '../../src/features/orders/OrderParts';
import { SubstitutionCard } from '../../src/features/orders/OrderExtras';
import { orderStateKey, orderStateStyle, packTimer, progressFive } from '../../src/features/orders/stateStyle';

const ticksKey = (orderId: string) => `pack_ticks_${orderId}`;
const lineKey = (it: OrderItem, idx: number) => `${idx}:${it.productId}`;
const DEFAULT_PACK_MS = 10 * 60_000;

export default function PackOrderScreen() {
  const router = useRouter();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { order, state, error: loadError, retry } = useOrder(orderId);
  const upsertOrder = useVendorStore(st => st.upsertOrder);
  const now = useNow(1000);

  const [ticks, setTicks] = useState<Record<string, true>>({});
  const [ticksLoaded, setTicksLoaded] = useState(false);
  const [packing, setPacking] = useState(false);
  const [packError, setPackError] = useState('');
  const [cancelled, setCancelled] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.title = 'Pack order | GlowVai Vendor';
  }, []);

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    AsyncStorage.getItem(ticksKey(orderId))
      .then(raw => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const next: Record<string, true> = {};
          parsed.forEach(k => typeof k === 'string' && (next[k] = true));
          setTicks(next);
        }
      })
      .catch(() => {})
      .finally(() => active && setTicksLoaded(true));
    return () => {
      active = false;
    };
  }, [orderId]);

  const items = useMemo(() => order?.items ?? [], [order]);
  const keys = useMemo(() => items.map(lineKey), [items]);
  const ticked = keys.filter(k => ticks[k]).length;
  const allTicked = items.length > 0 && ticked === items.length;

  const toggle = (key: string) => {
    setPackError('');
    setTicks(prev => {
      const next = { ...prev };
      if (next[key]) delete next[key];
      else next[key] = true;
      if (orderId) AsyncStorage.setItem(ticksKey(orderId), JSON.stringify(Object.keys(next))).catch(() => {});
      return next;
    });
  };

  const markPacked = async () => {
    if (!order || !allTicked || packing) return;
    setPacking(true);
    setPackError('');
    const checked = [...new Set(items.map(it => it.productId).filter(Boolean))];
    try {
      const res = await withTimeout(ordersApi.packed(order.orderId, checked), 20_000);
      upsertOrder(res.order ? normalizeOrder(res.order) : { ...order, status: 'PACKED', vendorStatus: 'PACKED', packedAt: Date.now(), updatedAt: Date.now() });
      if (!res.order) void refreshOrdersNow();
      AsyncStorage.removeItem(ticksKey(order.orderId)).catch(() => {});
      soundService.playSuccessDing();
      router.replace({ pathname: '/(vendor)/ready-pickup', params: { orderId: order.orderId } } as never);
    } catch (err) {
      const code = err instanceof VendorApiError ? err.code : '';
      if (code === 'ORDER_CANCELLED') {
        setCancelled(true);
        void refreshOrdersNow({ full: true });
      } else if (!(err instanceof VendorApiError) || code === 'NETWORK' || code === 'TIMEOUT') {
        // The answer may have been lost on a weak connection: look at the order before asking to try again.
        setPackError('Checking with GlowVai. The order may already be packed.');
        if (await orderReached(order.orderId, isPackedOrLater)) {
          setPackError('');
          AsyncStorage.removeItem(ticksKey(order.orderId)).catch(() => {});
          soundService.playSuccessDing();
          router.replace({ pathname: '/(vendor)/ready-pickup', params: { orderId: order.orderId } } as never);
        } else {
          setPackError(err instanceof Error && err.name === 'TimeoutError' ? 'GlowVai did not answer in time. Try again.' : friendlyError(err));
        }
      } else {
        setPackError(friendlyError(err));
      }
    } finally {
      setPacking(false);
    }
  };

  const plain = { title: 'Pack order', showBack: true };
  if (state === 'loading') return <ScreenShell header={plain} scroll={false} backgroundColor={Colors.surface}><StateView kind="loading" title="Loading order" /></ScreenShell>;
  if (state === 'error') return <ScreenShell header={plain} scroll={false} backgroundColor={Colors.surface}><StateView kind="error" title="We could not load this order" message={loadError} actionLabel="Retry" onAction={retry} /></ScreenShell>;
  if (!order) {
    return (
      <ScreenShell header={plain} scroll={false} backgroundColor={Colors.surface}>
        <StateView kind="empty" icon="search-outline" title="Order not found" message="It may have been removed, or the link is out of date." actionLabel="Back to orders" onAction={() => router.replace('/(vendor)/orders')} />
      </ScreenShell>
    );
  }

  const key = orderStateKey(order);
  const goDetail = () => router.replace({ pathname: '/(vendor)/order-detail', params: { orderId: order.orderId } } as never);
  if (cancelled || key !== 'PREPARING') {
    const cancelledNow = cancelled || key === 'CANCELLED';
    return (
      <ScreenShell header={orderHeader(order, 'Pack order')} scroll={false} backgroundColor={Colors.surface}>
        <StateView
          kind="empty"
          icon={cancelledNow ? 'close-circle-outline' : 'basket-outline'}
          title={cancelledNow ? 'This order was cancelled' : key === 'OFFER' ? 'Accept this order first' : 'Nothing to pack here'}
          message={cancelledNow ? 'Do not pack it. Put any picked items back on the shelf.' : key === 'OFFER' ? 'You can pack an order after GlowVai confirms it is yours.' : 'This order is past packing.'}
          actionLabel="Open order"
          onAction={goDetail}
        />
      </ScreenShell>
    );
  }

  const st = orderStateStyle(order);
  const packBy = order.sla?.packBy ?? (order.acceptedAt ? order.acceptedAt + (order.sla?.packMinutes ?? 10) * 60_000 : null);
  const timer = packTimer(packBy ?? (order.acceptedAt ? order.acceptedAt + DEFAULT_PACK_MS : null), now);
  const left = items.length - ticked;

  return (
    <ScreenShell
      header={orderHeader(order, 'Pack order')}
      backgroundColor={Colors.surface}
      contentContainerStyle={s.scroll}
      stickyFooter={
        <View style={s.footer}>
          {packError ? <Banner tone="danger" message={packError} /> : null}
          <Text style={s.helper} accessibilityLiveRegion="polite">
            {!ticksLoaded ? 'Loading your ticks' : allTicked ? 'Every item is ticked.' : `Tick every item first. ${left} left.`}
          </Text>
          <Button label="Mark packed" icon="cube-outline" onPress={markPacked} disabled={!allTicked || !ticksLoaded} loading={packing} />
        </View>
      }
    >
      <View style={s.stack}>
        <Card style={s.gap}>
          <FiveStepProgress steps={progressFive(order)} color={st.color} />
          {timer ? (
            <View style={[s.timer, { backgroundColor: timer.bg }]} accessible accessibilityRole="timer" accessibilityLabel={`Pack by timer, ${timer.text}`}>
              <Ionicons name="timer-outline" size={18} color={timer.color} />
              <Text style={[s.timerLabel, { color: timer.color }]}>Pack by</Text>
              <Text style={[s.timerValue, { color: timer.color }]}>{timer.text}</Text>
            </View>
          ) : null}
        </Card>

        <SubstitutionCard preference={order.substitutionPreference} />

        <Card padded={false}>
          <View style={s.listHead}>
            <Text style={orderText.sectionTitle}>Checklist</Text>
            <Text style={s.count}>{ticked} of {items.length} ticked</Text>
          </View>
          <View style={s.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: items.length, now: ticked }}>
            <View style={[s.fill, { width: `${items.length ? (ticked / items.length) * 100 : 0}%`, backgroundColor: st.color }]} />
          </View>
          {items.length === 0 ? (
            <StateView kind="empty" icon="cube-outline" title="No items on this order" message="Contact GlowVai support: this order has no items to pack." />
          ) : (
            items.map((it, idx) => {
              const k = keys[idx];
              const on = !!ticks[k];
              return (
                <View key={k} style={[s.item, orderText.divider]}>
                  <Pressable
                    onPress={() => toggle(k)}
                    disabled={!ticksLoaded || packing}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: !ticksLoaded || packing }}
                    accessibilityLabel={`${it.brand ? `${it.brand} ` : ''}${it.productName}, quantity ${it.quantity}`}
                    style={({ pressed }) => [s.tick, pressed && { opacity: 0.7 }]}
                  >
                    <View style={[s.box, on && { backgroundColor: st.color, borderColor: st.color }]}>
                      {on ? <Ionicons name="checkmark" size={22} color={Colors.textOnPrimary} /> : null}
                    </View>
                    <Thumb uri={it.imageUrl} size={48} />
                    <View style={s.text}>
                      {it.brand ? <Text style={orderText.muted} numberOfLines={1}>{it.brand}</Text> : null}
                      <Text style={[s.name, on && { color: Colors.textSecondary }]} numberOfLines={2}>{it.productName}</Text>
                      {it.variantLabel ? <Text style={orderText.muted}>{it.variantLabel}</Text> : null}
                    </View>
                    <View style={s.qty}><Text style={s.qtyText}>x{it.quantity}</Text></View>
                  </Pressable>
                  <Pressable
                    onPress={() => router.push({ pathname: '/(vendor)/support', params: { orderId: order.orderId, category: 'MISSING_PRODUCT', subject: `Issue with ${it.productName} on order ${order.reference}`.slice(0, 80) } } as never)}
                    accessibilityRole="link"
                    accessibilityLabel={`Report an issue with ${it.productName}`}
                    style={s.report}
                  >
                    <Ionicons name="flag-outline" size={16} color={Colors.primary} />
                    <Text style={s.reportText}>Report an issue</Text>
                  </Pressable>
                </View>
              );
            })
          )}
        </Card>
        <Text style={s.saved}>Ticks are saved on this phone until the order is packed.</Text>
      </View>
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  scroll: { padding: Spacing.lg, paddingBottom: Spacing.xl },
  stack: { gap: Spacing.md },
  gap: { gap: Spacing.lg },
  footer: { gap: Spacing.sm },
  helper: { fontFamily: FontFamily.medium, fontSize: 13, lineHeight: 18, color: Colors.textSecondary, textAlign: 'center' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44, paddingHorizontal: Spacing.md, borderRadius: 12 },
  timerLabel: { flex: 1, fontFamily: FontFamily.medium, fontSize: 14 },
  timerValue: { fontFamily: FontFamily.bold, fontSize: 18, fontVariant: ['tabular-nums'], textAlign: 'right' },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  count: { fontFamily: FontFamily.medium, fontSize: 13, color: Colors.textMuted, fontVariant: ['tabular-nums'] },
  track: { height: 6, backgroundColor: Colors.border, marginHorizontal: Spacing.lg, marginBottom: Spacing.md, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  item: { paddingHorizontal: Spacing.lg },
  tick: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 72, paddingTop: Spacing.sm },
  box: { width: 32, height: 32, borderRadius: 8, borderWidth: 2, borderColor: Colors.inputBorder, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.card },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontFamily: FontFamily.medium, fontSize: 15, lineHeight: 21, color: Colors.textPrimary },
  qty: { minWidth: 52, height: 40, paddingHorizontal: Spacing.sm, borderRadius: 10, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  qtyText: { fontFamily: FontFamily.bold, fontSize: 18, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  report: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  reportText: { fontFamily: FontFamily.medium, fontSize: 14, color: Colors.primary },
  saved: { fontFamily: FontFamily.regular, fontSize: 12, color: Colors.textMuted, textAlign: 'center' },
});
