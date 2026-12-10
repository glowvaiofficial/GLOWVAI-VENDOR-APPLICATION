/**
 * Earnings (PRD screen 21). GlowVai has no payout provider or commission rate for stores yet, so
 * the app shows no earnings, percentages, fees or payouts. It shows the real gross value of the
 * items in this store's accepted, packed and delivered orders (from GET /api/vendor/analytics),
 * labelled "Order value — not your earnings".
 * File: mobile/app/(vendor)/earnings.tsx
 */
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import LoadFailure from '../../src/features/money/LoadFailure';
import { Card, LinkRow, LoadingCard, Note, SectionLabel, StateCard, kit, page } from '../../src/features/money/ui';
import { formatINR } from '../../src/features/orders';
import { analyticsApi, type Analytics } from '../../src/services/vendorApi/analytics';
import { friendlyError, isNotAvailableError } from '../../src/services/vendorApi/http';
import { portalApi, type PayoutBuckets } from '../../src/services/vendorApi/portal';
import { bucketAmount, bucketLabel, type EarningsBucket } from '../../src/services/vendorApi/vendorGapRules';
import { Colors, Spacing } from '../../src/theme/tokens';
import { FontFamily } from '../../src/theme/typography';

export default function EarningsScreen() {
  const router = useRouter();
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [buckets, setBuckets] = useState<PayoutBuckets | null>(null);
  const [bucketError, setBucketError] = useState('');

  const loadBuckets = useCallback(async () => {
    setBucketError('');
    try {
      setBuckets(await portalApi.payoutBuckets());
    } catch (err) {
      setBucketError(friendlyError(err));
    }
  }, []);

  const load = useCallback(async () => {
    void loadBuckets();
    setError('');
    setUnavailable(false);
    try {
      setData(await analyticsApi.get(30));
    } catch (err) {
      setUnavailable(isNotAvailableError(err));
      setError(friendlyError(err));
    }
  }, [loadBuckets]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <View style={s.screen}>
      <ScreenShell
        header={{ title: 'Earnings' }}
        backgroundColor={Colors.surface}
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        <View style={page.body}>
          <StateCard
            icon="wallet-outline"
            title="Settlements will appear here once GlowVai sets up payouts"
            body="No payout has been made through the app yet, so there is no amount to show as your earnings."
          />

          <SectionLabel>Order value (last 30 days)</SectionLabel>
          {error && !data && unavailable ? (
            <StateCard icon="time-outline" title={error} body="Order value is not live yet. No amount is shown." />
          ) : error && !data ? (
            <LoadFailure subject="your order value" message={error} onRetry={() => void load()} />
          ) : !data ? (
            <LoadingCard label="Loading order value" />
          ) : data.orderValue.orderCount === 0 ? (
            <StateCard icon="receipt-outline" title="No accepted orders in the last 30 days" body="Order value appears here once you accept orders." />
          ) : (
            <View style={s.hero} accessible accessibilityLabel={`${data.orderValue.label}, ${formatINR(data.orderValue.amount)}, ${data.orderValue.orderCount} orders`}>
              <Text style={s.heroLabel}>{data.orderValue.label}</Text>
              <Text style={s.big}>{formatINR(data.orderValue.amount)}</Text>
              <View style={s.heroStrip}>
                <View style={s.heroCell}>
                  <Text style={s.heroCellLabel}>Orders</Text>
                  <Text style={s.heroCellValue}>{data.orderValue.orderCount}</Text>
                </View>
                <View style={[s.heroCell, s.heroCellBorder]}>
                  <Text style={s.heroCellLabel}>Period</Text>
                  <Text style={s.heroCellValue}>30 days</Text>
                </View>
              </View>
              <Text style={s.heroNote}>
                Accepted, packed and delivered. Cancelled orders are not counted.
                {data.bounds.truncated ? ` Based on the latest ${data.bounds.perQueryLimit} orders.` : ''}
              </Text>
            </View>
          )}

          <SectionLabel>Order value by day (last 14 days)</SectionLabel>
          <BucketCard buckets={buckets?.daily} kind="daily" error={bucketError} loaded={!!buckets} onRetry={() => void loadBuckets()} />

          <SectionLabel>Order value by week (last 8 weeks)</SectionLabel>
          <BucketCard buckets={buckets?.weekly} kind="weekly" error={bucketError} loaded={!!buckets} onRetry={() => void loadBuckets()} />

          <SectionLabel>Your orders</SectionLabel>
          <Card padded={false}>
            <LinkRow
              icon="stats-chart-outline"
              label="Store activity"
              detail="Orders per day, accepted and declined"
              onPress={() => router.push('/(vendor)/analytics')}
              last
            />
          </Card>

          <SectionLabel>Payouts</SectionLabel>
          <Card padded={false}>
            <LinkRow icon="swap-horizontal-outline" label="Settlements" detail="Bank transfers from GlowVai" onPress={() => router.push('/(vendor)/payout-detail')} />
            <LinkRow icon="card-outline" label="Bank account" detail="Where your payouts are sent" onPress={() => router.push('/(vendor)/bank-edit')} />
            <LinkRow icon="document-text-outline" label="Tax documents" detail="Statements from GlowVai" onPress={() => router.push('/(vendor)/tax-documents')} last />
          </Card>

          <Note>For a payment question, contact GlowVai support.</Note>
        </View>
      </ScreenShell>
    </View>
  );
}

/** Delivered-order earnings per IST day or week. Shows net when GlowVai has set the commission rate, otherwise order value. */
function BucketCard({
  buckets,
  kind,
  error,
  loaded,
  onRetry,
}: {
  buckets?: EarningsBucket[];
  kind: 'daily' | 'weekly';
  error: string;
  loaded: boolean;
  onRetry: () => void;
}) {
  if (!loaded && error) return <LoadFailure subject="your earnings" message={error} onRetry={onRetry} />;
  if (!loaded) return <LoadingCard label="Loading earnings" />;
  if (!buckets?.length) {
    return <StateCard icon="receipt-outline" title="No delivered orders in this period" body="Earnings show here once orders are delivered." />;
  }
  const net = buckets.some(b => bucketAmount(b).isNet);
  return (
    <Card padded={false}>
      {buckets.map((b, i) => {
        const amount = bucketAmount(b);
        return (
          <View key={b.key} style={[s.bucketRow, i < buckets.length - 1 && s.bucketDivider]} accessible accessibilityLabel={`${bucketLabel(b.key, kind)}, ${b.orders} orders, ${formatINR(amount.value)}${amount.isNet ? ' net' : ' order value'}`}>
            <View style={{ flex: 1 }}>
              <Text style={s.bucketTitle}>{bucketLabel(b.key, kind)}</Text>
              <Text style={kit.muted}>{b.orders} {b.orders === 1 ? 'order' : 'orders'}</Text>
            </View>
            <Text style={s.bucketAmount}>{formatINR(amount.value)}</Text>
          </View>
        );
      })}
      <Text style={[kit.muted, s.bucketNote]}>{net ? 'Net of GlowVai commission.' : 'Order value. Commission is not set yet, so this is not your payout.'}</Text>
    </Card>
  );
}

const s = StyleSheet.create({
  bucketRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, minHeight: 56 },
  bucketDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  bucketTitle: { fontFamily: FontFamily.semibold, fontSize: 15, color: Colors.textPrimary },
  bucketAmount: { fontFamily: FontFamily.bold, fontSize: 16, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  bucketNote: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md },
  screen: { flex: 1, backgroundColor: Colors.surface },
  content: { paddingBottom: Spacing.lg },
  hero: { backgroundColor: Colors.primary, borderRadius: 16, padding: Spacing.lg, gap: Spacing.sm },
  heroLabel: { fontFamily: FontFamily.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.8, textTransform: 'uppercase', color: Colors.onPrimaryMuted },
  big: { fontFamily: FontFamily.bold, fontSize: 34, lineHeight: 42, letterSpacing: -0.6, color: Colors.textOnPrimary, fontVariant: ['tabular-nums'] },
  heroStrip: { flexDirection: 'row', backgroundColor: Colors.onPrimarySoft, borderRadius: 12, paddingVertical: Spacing.md },
  heroCell: { flex: 1, paddingHorizontal: Spacing.md, gap: 2 },
  heroCellBorder: { borderLeftWidth: 1, borderLeftColor: Colors.onPrimaryLine },
  heroCellLabel: { fontFamily: FontFamily.medium, fontSize: 12, lineHeight: 16, color: Colors.onPrimaryMuted },
  heroCellValue: { fontFamily: FontFamily.bold, fontSize: 17, lineHeight: 24, color: Colors.textOnPrimary, fontVariant: ['tabular-nums'] },
  heroNote: { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 16, color: Colors.onPrimaryMuted },
});
