/**
 * Stock suggestions: products that sell fast and are running low, and products that sold recently but are not available
 * now. Counted from this store's own orders, from GET /api/vendor/recommendations. Every row shows the numbers behind it.
 * File: mobile/app/(vendor)/recommended-skus.tsx
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import ScreenShell from '../../src/components/ScreenShell';
import LoadFailure from '../../src/features/money/LoadFailure';
import { Card, LoadingCard, Note, SectionLabel, StateCard, kit, page } from '../../src/features/money/ui';
import { friendlyError } from '../../src/services/vendorApi/http';
import { fastLowStockLine, insightsApi, soldBeforeLine, type Recommendations } from '../../src/services/vendorApi/insights';
import { Colors, Spacing } from '../../src/theme/tokens';
import { FontFamily } from '../../src/theme/typography';

export default function RecommendedSkusScreen() {
  const router = useRouter();
  const [data, setData] = useState<Recommendations | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    setData(null);
    try {
      setData(await insightsApi.recommendations());
    } catch (err) {
      setError(friendlyError(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const openInventory = () => router.push('/(vendor)/catalog' as never);

  const Row = ({ name, line, last }: { name: string; line: string; last: boolean }) => (
    <Pressable
      onPress={openInventory}
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${line}. Opens Inventory`}
      style={[s.row, !last && s.divider]}
    >
      <Text style={s.name}>{name}</Text>
      <Text style={kit.muted}>{line}</Text>
    </Pressable>
  );

  return (
    <ScreenShell header={{ title: 'Stock suggestions', showBack: true }} backgroundColor={Colors.surface}>
      <View style={page.body}>
        {error && !data ? (
          <LoadFailure subject="your stock suggestions" message={error} onRetry={() => void load()} />
        ) : !data ? (
          <LoadingCard label="Loading your stock suggestions" />
        ) : !data.enoughHistory ? (
          <StateCard
            icon="bulb-outline"
            title="Not enough orders yet"
            body={`Suggestions start once your store has ${data.minOrdersNeeded} orders. You have ${data.ordersConsidered} so far.`}
          />
        ) : (
          <>
            <Note>Worked out from your store's own orders in the last 30 days. These are counts, not predictions.</Note>
            {data.truncated ? <Note>Only your newest 500 orders were counted.</Note> : null}

            <SectionLabel>Selling fast, running low</SectionLabel>
            {data.fastLowStock.length === 0 ? (
              <StateCard icon="checkmark-circle-outline" title="Nothing is selling faster than your stock" body="Fast-selling products with little stock left will show up here." />
            ) : (
              <Card padded={false}>
                {data.fastLowStock.map((i, n) => (
                  <Row key={i.productId} name={i.name} line={fastLowStockLine(i)} last={n === data.fastLowStock.length - 1} />
                ))}
              </Card>
            )}

            <SectionLabel>Sold before, not available now</SectionLabel>
            {data.soldBeforeUnavailable.length === 0 ? (
              <StateCard icon="checkmark-circle-outline" title="Everything you sold is still available" body="Products that sold but ran out or left your list will show up here." />
            ) : (
              <Card padded={false}>
                {data.soldBeforeUnavailable.map((i, n) => (
                  <Row key={i.productId} name={i.name} line={soldBeforeLine(i)} last={n === data.soldBeforeUnavailable.length - 1} />
                ))}
              </Card>
            )}
          </>
        )}
      </View>
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  row: { padding: Spacing.lg, gap: 2 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  name: { fontFamily: FontFamily.semibold, fontSize: 15, color: Colors.textPrimary },
});
