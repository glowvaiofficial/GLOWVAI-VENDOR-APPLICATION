/**
 * Building blocks shared by the order detail, pack and ready-for-pickup screens:
 * the state-tinted header, the items card, the pickup code card, the dispatch status card
 * and the handover checklist.
 * File: mobile/src/features/orders/OrderParts.tsx
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { ApproachMap } from '../../components/ApproachMap';
import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors, Spacing } from '../../theme/tokens';
import { FontFamily } from '../../theme/typography';
import type { Order } from '../../store/useVendorStore';
import { friendlyError } from '../../services/vendorApi/http';
import { portalApi } from '../../services/vendorApi/portal';
import { ordersApi, type RiderEta } from '../../services/vendorApi/orders';
import { Button, Card } from '../../ui';
import { Banner, KeyValueRow, StateChip, Thumb, orderText } from '../../ui/orderKit';
import { dispatchView, formatRupees, orderStateStyle, orderStateKey } from './stateStyle';
import type { AppHeaderProps } from '../../components/AppHeader';

/** Header for every order screen: back, title, the order id as subtitle, the state chip on the right, tinted by state. */
export function orderHeader(order: Order | undefined, title: string): AppHeaderProps {
  if (!order) return { title, showBack: true };
  const st = orderStateStyle(order);
  return {
    title,
    subtitle: order.reference,
    showBack: true,
    tint: st.tint,
    rightActions: <StateChip state={orderStateKey(order)} compact />,
  };
}

export function ItemsCard({ order, title = 'Items', check }: { order: Order; title?: string; check?: (it: Order['items'][number]) => 'ok' | 'short' | 'unknown' }) {
  const units = order.itemCount || order.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <Card padded={false}>
      <View style={p.cardHead}>
        <Text style={orderText.sectionTitle}>{title}</Text>
        <Text style={p.headCount}>{units} {units === 1 ? 'unit' : 'units'}</Text>
      </View>
      {order.items.map((it, i) => {
        const c = check?.(it);
        return (
          <View key={`${it.productId}-${i}`} style={[p.item, orderText.divider]}>
            <Thumb uri={it.imageUrl} size={48} />
            <View style={p.itemText}>
              {it.brand ? <Text style={orderText.muted} numberOfLines={1}>{it.brand}</Text> : null}
              <Text style={p.itemName} numberOfLines={2}>{it.productName}</Text>
              {it.variantLabel ? <Text style={orderText.muted}>{it.variantLabel}</Text> : null}
              <Text style={[orderText.muted, p.tab]}>{formatRupees(it.price)} each · x{it.quantity}</Text>
            </View>
            <View style={p.itemRight}>
              <Text style={p.itemTotal}>{formatRupees(it.price * it.quantity)}</Text>
              {c ? (
                <View style={p.check} accessible accessibilityLabel={c === 'ok' ? 'In stock' : c === 'short' ? 'Not enough stock' : 'Stock not checked'}>
                  <Ionicons
                    name={c === 'ok' ? 'checkmark-circle' : c === 'short' ? 'close-circle' : 'remove-circle-outline'}
                    size={20}
                    color={c === 'ok' ? Colors.success : c === 'short' ? Colors.danger : Colors.slate}
                  />
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
      <View style={[p.totals, orderText.divider]}>
        <KeyValueRow label="Items value" value={formatRupees(order.itemsValue)} strong />
      </View>
    </Card>
  );
}

/** The pickup code for the rider: huge tabular mono digits, a Copy button, the parcel reference. */
export function PickupCodeCard({ order }: { order: Order }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [code, setCode] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const inflight = useRef(false);

  const load = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    setState('loading');
    setError('');
    try {
      const info = await portalApi.pickup(order.orderId);
      setCode(info.code);
      setVerified(!!info.verifiedAt);
      setState('ready');
    } catch (err) {
      setError(friendlyError(err));
      setState('error');
    } finally {
      inflight.current = false;
    }
  }, [order.orderId]);

  useEffect(() => {
    void load();
  }, [load, order.status]);

  const copy = async () => {
    if (!code) return;
    try {
      await Clipboard.setStringAsync(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy. Read the code out instead.');
    }
  };

  return (
    <Card style={p.codeCard}>
      <Text style={p.codeKicker}>PICKUP CODE</Text>
      {state === 'loading' ? <ActivityIndicator color={Colors.teal} style={{ marginVertical: Spacing.xl }} /> : null}
      {state === 'error' ? (
        <>
          <Banner tone="danger" message={error} />
          <Button label="Try again" variant="secondary" compact onPress={load} />
        </>
      ) : null}
      {state === 'ready' && code ? (
        <>
          <Text style={p.code} selectable accessibilityLabel={`Pickup code ${code.split('').join(' ')}`}>{code}</Text>
          <Text style={p.codeHint}>Show this to the rider</Text>
          <Button label={copied ? 'Copied' : 'Copy code'} icon={copied ? 'checkmark' : 'copy-outline'} variant="secondary" compact onPress={copy} />
        </>
      ) : null}
      {state === 'ready' && !code ? (
        <Text style={p.codeHint}>{verified ? 'The rider has collected this order.' : 'There is no pickup code for this order right now.'}</Text>
      ) : null}
      <View style={p.parcel}>
        <Text style={p.parcelLabel}>Parcel reference</Text>
        <Text style={p.parcelRef} selectable numberOfLines={1} adjustsFontSizeToFit>{order.reference}</Text>
      </View>
    </Card>
  );
}

/** "About 6 min away (1.8 km)": how far the delivery partner is from this store. Quiet when unknown. Refreshes every 30 seconds. */
function RiderEtaLine({ orderId }: { orderId: string }) {
  const [eta, setEta] = useState<RiderEta | null>(null);
  React.useEffect(() => {
    let live = true;
    const run = () => ordersApi.riderEta(orderId).then(e => live && setEta(e)).catch(() => undefined);
    void run();
    const t = setInterval(run, 30_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [orderId]);
  if (!eta) return null;
  return (
    <>
      <Text style={p.dispatchDetail}>{`Delivery partner is about ${eta.minutes} min away (${eta.km} km)`}</Text>
      {eta.line ? <ApproachMap line={eta.line} /> : null}
    </>
  );
}

export function DispatchCard({ order }: { order: Order }) {
  const v = dispatchView(order);
  return (
    <View style={[p.dispatch, { backgroundColor: v.bg, borderColor: v.color }]} accessibilityLiveRegion="polite">
      <View style={[p.dispatchIcon, { backgroundColor: Colors.card }]}>
        {v.waiting ? <ActivityIndicator color={v.color} /> : <Ionicons name={v.icon as never} size={22} color={v.color} />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[p.dispatchTitle, { color: Colors.textPrimary }]}>{v.title}</Text>
        <Text style={p.dispatchDetail}>{v.detail}</Text>
        {order.rider?.firstName ? <RiderEtaLine orderId={order.orderId} /> : null}
      </View>
    </View>
  );
}

const CHECKS = ['The parcel is sealed and the order id is on it', 'The items match the order', 'The rider shows the same pickup code'];

/** A local tick list for the handover (not sent anywhere). */
export function HandoverChecklist() {
  const [on, setOn] = useState<Record<number, true>>({});
  return (
    <Card padded={false}>
      <View style={p.cardHead}>
        <Text style={orderText.sectionTitle}>Handover checklist</Text>
        <Text style={p.headCount}>{Object.keys(on).length}/{CHECKS.length}</Text>
      </View>
      {CHECKS.map((label, i) => {
        const done = !!on[i];
        return (
          <Pressable
            key={label}
            onPress={() => setOn(prev => { const n = { ...prev }; if (n[i]) delete n[i]; else n[i] = true; return n; })}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            style={[p.checkRow, orderText.divider]}
          >
            <View style={[p.box, done && { backgroundColor: Colors.teal, borderColor: Colors.teal }]}>
              {done ? <Ionicons name="checkmark" size={20} color={Colors.textOnPrimary} /> : null}
            </View>
            <Text style={[p.checkText, done && { color: Colors.textMuted }]}>{label}</Text>
          </Pressable>
        );
      })}
    </Card>
  );
}

export const p = StyleSheet.create({
  tab: { fontVariant: ['tabular-nums'] },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  headCount: { fontFamily: FontFamily.medium, fontSize: 13, color: Colors.textMuted, fontVariant: ['tabular-nums'] },
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 72, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  itemText: { flex: 1, minWidth: 0, gap: 2 },
  itemName: { fontFamily: FontFamily.medium, fontSize: 15, lineHeight: 20, color: Colors.textPrimary },
  itemRight: { alignItems: 'flex-end', gap: 4 },
  itemTotal: { fontFamily: FontFamily.bold, fontSize: 15, color: Colors.textPrimary, fontVariant: ['tabular-nums'], textAlign: 'right' },
  check: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  totals: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },

  codeCard: { alignItems: 'center', gap: Spacing.md, backgroundColor: Colors.tealLight, borderColor: Colors.tealBorder },
  codeKicker: { fontFamily: FontFamily.bold, fontSize: 12, lineHeight: 16, letterSpacing: 1, color: Colors.tealText },
  code: { fontFamily: FontFamily.monoBold, fontSize: 52, lineHeight: 62, letterSpacing: 8, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  codeHint: { fontFamily: FontFamily.medium, fontSize: 15, lineHeight: 20, color: Colors.tealText, textAlign: 'center' },
  parcel: { alignSelf: 'stretch', alignItems: 'center', gap: 2, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.tealBorder },
  parcelLabel: { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 16, color: Colors.textSecondary },
  parcelRef: { fontFamily: FontFamily.monoBold, fontSize: 24, lineHeight: 32, color: Colors.textPrimary },

  dispatch: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.lg, borderRadius: 16, borderWidth: 1 },
  dispatchIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dispatchTitle: { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 22 },
  dispatchDetail: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, color: Colors.textSecondary, marginTop: 2 },

  checkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 56, paddingHorizontal: Spacing.lg },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: Colors.inputBorder, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.card },
  checkText: { flex: 1, fontFamily: FontFamily.medium, fontSize: 15, lineHeight: 20, color: Colors.textPrimary },
});
