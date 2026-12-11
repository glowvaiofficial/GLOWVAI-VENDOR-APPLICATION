/**
 * Returns (PRD screen 18): read-only list of return and replacement requests on this store's orders
 * (GET /api/vendor/returns). GlowVai staff decide every return; the store only sees what is coming back.
 * Saved data is shown when GlowVai cannot be reached (see vendorFetch). No sample data.
 * File: mobile/app/(vendor)/returns.tsx
 */
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import LoadFailure from '../../src/features/money/LoadFailure';
import { formatDateIST } from '../../src/features/money/format';
import { Button, Card, LoadingCard, Note, Pill, Segmented, StateCard, kit, page } from '../../src/features/money/ui';
import { useConnectionStatus } from '../../src/services/connection';
import { friendlyError, isNotAvailableError } from '../../src/services/vendorApi/http';
import {
  FILTER_OPTIONS,
  filterCounts,
  filterReturns,
  itemLine,
  orderRef,
  reasonLabel,
  returnsApi,
  statusLabel,
  statusTone,
  typeLabel,
  type ReturnFilter,
  type VendorReturn,
} from '../../src/services/vendorApi/returns';
import { Colors, Spacing } from '../../src/theme/tokens';
import { FontFamily, TypeScale } from '../../src/theme/typography';

export default function ReturnsScreen() {
  const router = useRouter();
  const conn = useConnectionStatus();
  const [data, setData] = useState<VendorReturn[] | null>(null);
  const [filter, setFilter] = useState<ReturnFilter>('all');
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setUnavailable(false);
    try {
      setData(await returnsApi.list());
    } catch (err) {
      setUnavailable(isNotAvailableError(err));
      setError(friendlyError(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const counts = useMemo(() => filterCounts(data ?? []), [data]);
  const rows = useMemo(() => filterReturns(data ?? [], filter), [data, filter]);
  const goSupport = () => router.push('/(vendor)/support' as never);

  return (
    <ScreenShell
      header={{ title: 'Returns', showBack: true }}
      backgroundColor={Colors.surface}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
    >
      <View style={page.body}>
        <Note>GlowVai decides returns. This list is so you know what is coming back to you.</Note>

        {error && !data && unavailable ? (
          <StateCard icon="time-outline" title={error} body="Returns are not live yet. Nothing is shown." />
        ) : error && !data ? (
          <LoadFailure subject="your returns" message={error} onRetry={() => void load()} />
        ) : !data ? (
          <LoadingCard label="Loading returns" />
        ) : (
          <>
            {conn !== 'online' ? <Note icon="cloud-offline-outline">Showing saved data. It updates when you are back online.</Note> : null}
            {error ? <Note>Could not refresh just now. Pull down to try again.</Note> : null}

            {data.length === 0 ? (
              <StateCard
                icon="return-down-back-outline"
                title="No returns"
                body="When a customer asks to return something from your orders it will show here."
              />
            ) : (
              <>
                <Segmented<ReturnFilter>
                  label="Show returns"
                  options={FILTER_OPTIONS.map(o => ({ key: o.key, label: `${o.label} (${counts[o.key]})` }))}
                  value={filter}
                  onChange={setFilter}
                />
                {rows.length === 0 ? (
                  <StateCard
                    icon="checkmark-circle-outline"
                    title={filter === 'open' ? 'Nothing open right now' : 'Nothing closed yet'}
                    body="Choose All to see every return."
                  />
                ) : (
                  rows.map(r => (
                    <ReturnCard key={r.returnId} item={r} onOpenOrder={() => router.push({ pathname: '/(vendor)/order-detail', params: { orderId: r.orderId } } as never)} />
                  ))
                )}
              </>
            )}
          </>
        )}

        <Button label="Contact support" variant="secondary" icon="help-buoy-outline" onPress={goSupport} />
      </View>
    </ScreenShell>
  );
}

function ReturnCard({ item, onOpenOrder }: { item: VendorReturn; onOpenOrder: () => void }) {
  const status = statusLabel(item.status);
  const ref = orderRef(item.orderId);
  const asked = item.createdAt ? `Asked on ${formatDateIST(item.createdAt, { weekday: false, withYear: false })}` : '';
  return (
    <Card style={s.card}>
      <View style={s.top}>
        {item.orderId ? (
          <Pressable onPress={onOpenOrder} accessibilityRole="link" accessibilityLabel={`Open order ${ref}`} hitSlop={8} style={s.refWrap}>
            <Text style={s.ref} numberOfLines={1}>Order {ref}</Text>
          </Pressable>
        ) : (
          <Text style={[s.ref, s.refPlain]} numberOfLines={1}>Order</Text>
        )}
        <Pill label={status} tone={statusTone(item.status)} />
      </View>
      <Text style={s.type}>{typeLabel(item.type)}</Text>
      <Text style={s.reason}>{reasonLabel(item.reason)}</Text>
      {item.items.map((it, i) => (
        <Text key={`${it.productId}-${i}`} style={s.item} numberOfLines={2}>{itemLine(it)}</Text>
      ))}
      {asked ? <Text style={kit.muted}>{asked}</Text> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  card: { gap: 4 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  refWrap: { flex: 1, minWidth: 0, minHeight: 32, justifyContent: 'center' },
  ref: { ...TypeScale.bodyStrong, color: Colors.primary, textDecorationLine: 'underline' },
  refPlain: { color: Colors.textPrimary, textDecorationLine: 'none' },
  type: { ...TypeScale.label, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 },
  reason: { ...TypeScale.body, fontFamily: FontFamily.medium, color: Colors.textPrimary },
  item: { ...TypeScale.body, color: Colors.textSecondary },
});
