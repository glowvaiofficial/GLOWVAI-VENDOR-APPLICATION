/**
 * Offers running on GlowVai, read only, from GET /api/vendor/offers. GlowVai sets the offers; they do not change payouts.
 * File: mobile/app/(vendor)/promotions.tsx
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import LoadFailure from '../../src/features/money/LoadFailure';
import { Card, LoadingCard, Note, Pill, StateCard, kit, page } from '../../src/features/money/ui';
import { friendlyError } from '../../src/services/vendorApi/http';
import { insightsApi, validUntilLabel, type Offer } from '../../src/services/vendorApi/insights';
import { Colors, Spacing } from '../../src/theme/tokens';
import { FontFamily } from '../../src/theme/typography';

export default function PromotionsScreen() {
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    setOffers(null);
    try {
      setOffers(await insightsApi.offers());
    } catch (err) {
      setError(friendlyError(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ScreenShell header={{ title: 'Offers running on GlowVai', showBack: true }} backgroundColor={Colors.surface}>
      <View style={page.body}>
        <Note>Offers are set by GlowVai. They do not change your payouts, and you cannot create or edit them here.</Note>
        {error && !offers ? (
          <LoadFailure subject="the offers" message={error} onRetry={() => void load()} />
        ) : !offers ? (
          <LoadingCard label="Loading offers" />
        ) : offers.length === 0 ? (
          <StateCard icon="pricetags-outline" title="No offers are running right now" body="Offers GlowVai runs for customers will appear here." />
        ) : (
          offers.map(o => {
            const until = validUntilLabel(o.validUntil);
            return (
              <Card key={o.id} style={{ gap: Spacing.sm }}>
                <View style={s.head}>
                  <Text style={s.title}>{o.title}</Text>
                  <Pill label={o.type === 'COUPON' ? 'Coupon' : 'Offer'} tone="info" />
                </View>
                {o.description ? <Text style={kit.body}>{o.description}</Text> : null}
                {o.code ? (
                  <Text style={kit.muted}>
                    Code <Text style={s.code}>{o.code}</Text>
                  </Text>
                ) : null}
                {until ? <Text style={kit.muted}>{until}</Text> : null}
                <Text style={kit.muted}>
                  {o.appliesToAllProducts
                    ? 'Covers all products'
                    : o.yourProducts.length > 0
                      ? `Covers your products: ${o.yourProducts.map(p => p.name).join(', ')}`
                      : 'Does not cover any of your products'}
                </Text>
              </Card>
            );
          })
        )}
      </View>
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.md },
  title: { flex: 1, fontFamily: FontFamily.semibold, fontSize: 16, color: Colors.textPrimary },
  code: { fontFamily: FontFamily.mono, color: Colors.textPrimary },
});
