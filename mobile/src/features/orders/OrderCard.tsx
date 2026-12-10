/**
 * One order in the Orders list. Memoised. The card body opens the order; the primary action per state sits at the bottom:
 * Offers: Accept + Decline, Preparing: Pack, Packed: Show pickup code.
 * File: mobile/src/features/orders/OrderCard.tsx
 */
import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors, Spacing } from '../../theme/tokens';
import { FontFamily } from '../../theme/typography';
import type { Order } from '../../store/useVendorStore';
import { Button } from '../../ui';
import { CountdownChip, PaymentChip, StateChip, ThumbStrip } from '../../ui/orderKit';
import { formatAgo, unitCount } from './model';
import { customerAreaLine, formatRupees, orderStateKey, tabOf } from './stateStyle';
import OfferActions from './OfferActions';

function OrderCard({
  order,
  now,
  onOpen,
  onPack,
  onShowCode,
}: {
  order: Order;
  now: number;
  onOpen: (o: Order) => void;
  onPack: (o: Order) => void;
  onShowCode: (o: Order) => void;
}) {
  const units = order.itemCount || unitCount(order);
  const area = customerAreaLine(order);
  const tab = tabOf(order);
  return (
    <View style={c.card}>
      <Pressable
        onPress={() => onOpen(order)}
        accessibilityRole="button"
        accessibilityLabel={`Order ${order.reference}, ${units} ${units === 1 ? 'item' : 'items'}, ${formatRupees(order.itemsValue)}. Open`}
        style={({ pressed }) => [c.body, pressed && { backgroundColor: Colors.surface }]}
      >
        <View style={c.top}>
          <Text style={c.ref} numberOfLines={1}>{order.reference}</Text>
          <StateChip state={orderStateKey(order)} compact />
        </View>
        <View style={c.line}>
          <Text style={c.muted}>{formatAgo(order.placedAt, now) ? `Placed ${formatAgo(order.placedAt, now)}` : ''}</Text>
          {order.isOffer ? <CountdownChip expiresAt={order.offerExpiresAt} startAt={order.placedAt} /> : null}
        </View>
        <ThumbStrip items={order.items} />
        <View style={c.line}>
          <Text style={c.summary}>{units} {units === 1 ? 'item' : 'items'} · {formatRupees(order.itemsValue)}</Text>
          <PaymentChip method={order.paymentMethod} />
        </View>
        {area ? <Text style={c.muted} numberOfLines={1}>{area}</Text> : null}
      </Pressable>
      {tab === 'offers' ? (
        <View style={c.foot}><OfferActions order={order} compact /></View>
      ) : orderStateKey(order) === 'PREPARING' ? (
        <View style={c.foot}><Button label="Pack" icon="basket-outline" compact onPress={() => onPack(order)} /></View>
      ) : tab === 'packed' ? (
        <View style={c.foot}>
          <Button
            label={order.status === 'PACKED' ? 'Ready for pickup' : 'Show pickup code'}
            icon={order.status === 'PACKED' ? 'checkmark-done-outline' : 'keypad-outline'}
            compact
            onPress={() => onShowCode(order)}
          />
        </View>
      ) : null}
    </View>
  );
}

export default memo(OrderCard);

const c = StyleSheet.create({
  card: { backgroundColor: Colors.card, borderRadius: 16, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  body: { padding: Spacing.lg, gap: Spacing.md },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  ref: { flexShrink: 1, fontFamily: FontFamily.monoBold, fontSize: 15, lineHeight: 20, color: Colors.textPrimary },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  summary: { flex: 1, fontFamily: FontFamily.medium, fontSize: 15, lineHeight: 20, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  muted: { flexShrink: 1, fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, color: Colors.textMuted },
  foot: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg },
});
