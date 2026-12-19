/**
 * Restock list: products at or below their low-stock level, from GET /api/vendor/restock. A reminder to share with
 * your supplier, not an order: nothing is ordered from here.
 * File: mobile/app/(vendor)/procurement.tsx
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import LoadFailure from '../../src/features/money/LoadFailure';
import { Button, Card, LoadingCard, Note, StateCard, kit, page } from '../../src/features/money/ui';
import { friendlyError } from '../../src/services/vendorApi/http';
import { insightsApi, restockShareText, type RestockList } from '../../src/services/vendorApi/insights';
import { Colors, Spacing } from '../../src/theme/tokens';
import { FontFamily } from '../../src/theme/typography';

export default function RestockListScreen() {
  const [data, setData] = useState<RestockList | null>(null);
  const [error, setError] = useState('');
  const [shareError, setShareError] = useState('');

  const load = useCallback(async () => {
    setError('');
    setData(null);
    try {
      setData(await insightsApi.restock());
    } catch (err) {
      setError(friendlyError(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const share = async () => {
    if (!data) return;
    setShareError('');
    try {
      await Share.share({ message: restockShareText(data.items) });
    } catch {
      setShareError('Could not open the share sheet. Please try again.');
    }
  };

  return (
    <ScreenShell header={{ title: 'Restock list', showBack: true }} backgroundColor={Colors.surface}>
      <View style={page.body}>
        {error && !data ? (
          <LoadFailure subject="your restock list" message={error} onRetry={() => void load()} />
        ) : !data ? (
          <LoadingCard label="Loading your restock list" />
        ) : data.items.length === 0 ? (
          <StateCard icon="checkmark-circle-outline" title="Nothing is running low" body="Products at or below their low-stock level will appear here." />
        ) : (
          <>
            <Note>
              This is a reminder, not an order. Nothing is ordered from here. Share the list with your supplier.
            </Note>
            <Card padded={false}>
              {data.items.map((i, n) => (
                <View
                  key={i.productId}
                  style={[s.row, n < data.items.length - 1 && s.divider]}
                  accessible
                  accessibilityLabel={`${i.name}, ${i.stock} left, sold ${i.soldLast30} in the last 30 days`}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.name}>{i.name}</Text>
                    <Text style={kit.muted}>Sold {i.soldLast30} in the last 30 days</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={s.left}>{i.stock} left</Text>
                    <Text style={kit.muted}>Low at {i.threshold}</Text>
                  </View>
                </View>
              ))}
            </Card>
            {shareError ? <Note>{shareError}</Note> : null}
            <Button label="Share list" icon="share-outline" onPress={() => void share()} />
          </>
        )}
      </View>
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.md, padding: Spacing.lg, alignItems: 'flex-start' },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  name: { fontFamily: FontFamily.semibold, fontSize: 15, color: Colors.textPrimary },
  left: { fontFamily: FontFamily.bold, fontSize: 16, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
});
