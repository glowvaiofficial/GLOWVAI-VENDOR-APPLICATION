/**
 * The incoming-offer alert (shown as a sheet over any screen): order id, state chip, countdown,
 * thumbnails, item count and total, customer area, then Decline / Accept and "Review details".
 * Closing keeps the offer in Orders, Offers. Android back only closes; it never declines.
 * File: mobile/src/features/orders/OfferCard.tsx
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors, Spacing } from '../../theme/tokens';
import { FontFamily } from '../../theme/typography';
import type { Order } from '../../store/useVendorStore';
import { Button } from '../../ui';
import { Banner, CountdownBar, PaymentChip, StateChip, ThumbStrip } from '../../ui/orderKit';
import { customerAreaLine, formatRupees } from './stateStyle';
import OfferActions from './OfferActions';

export interface OfferCardProps {
  order: Order;
  /** Set by the host when the order left this store's offers (taken, cancelled or withdrawn). */
  serverOutcome?: 'gone' | 'cancelled';
  onInteract?: () => void;
  onReview?: (order: Order) => void;
  onClose?: () => void;
  /** Called after the server confirmed a decline (defaults to onClose). */
  onDeclined?: () => void;
}

export default function OfferCard({ order, serverOutcome, onInteract, onReview, onClose, onDeclined }: OfferCardProps) {
  const area = customerAreaLine(order);
  const units = order.itemCount || order.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <View style={c.wrap}>
      <View style={c.head}>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <Text style={c.ref} numberOfLines={1} selectable>{order.reference}</Text>
          <StateChip state={serverOutcome === 'cancelled' ? 'CANCELLED' : serverOutcome === 'gone' ? 'EXPIRED' : 'OFFER'} compact />
        </View>
        {onClose ? (
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close. The offer stays in Orders, Offers" style={c.close}>
            <Ionicons name="close" size={22} color={Colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      <CountdownBar expiresAt={order.offerExpiresAt} startAt={order.placedAt} />
      <ThumbStrip items={order.items} max={4} />
      <View style={c.line}>
        <Text style={c.summary}>{units} {units === 1 ? 'item' : 'items'} · {formatRupees(order.itemsValue)}</Text>
        <PaymentChip method={order.paymentMethod} />
      </View>
      {area ? <Text style={c.muted}>{area}</Text> : null}

      {serverOutcome ? (
        <>
          <Banner tone="warning" message={serverOutcome === 'cancelled' ? 'This order was cancelled.' : 'This offer is no longer available to your store.'} />
          {onClose ? <Button label="Close" onPress={onClose} /> : null}
        </>
      ) : (
        <>
          <OfferActions order={order} onInteract={onInteract} onDeclined={onDeclined ?? onClose} onNavigate={onClose} />
          {onReview ? <Button label="Review details" variant="ghost" compact onPress={() => onReview(order)} /> : null}
        </>
      )}
    </View>
  );
}

const c = StyleSheet.create({
  wrap: { gap: Spacing.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  ref: { fontFamily: FontFamily.monoBold, fontSize: 18, lineHeight: 26, color: Colors.textPrimary },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginTop: -6, marginRight: -8 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  summary: { flex: 1, fontFamily: FontFamily.medium, fontSize: 16, lineHeight: 22, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  muted: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, color: Colors.textMuted },
});
