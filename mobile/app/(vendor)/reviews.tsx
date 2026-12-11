/**
 * Ratings and reviews (PRD screen 19): read-only. The average, a bar per star level, and the latest approved
 * reviews of products from this store's orders (GET /api/vendor/reviews). Saved data is shown when GlowVai cannot
 * be reached (see vendorFetch). No sample data.
 * File: mobile/app/(vendor)/reviews.tsx
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import LoadFailure from '../../src/features/money/LoadFailure';
import { formatDateIST } from '../../src/features/money/format';
import { Card, LoadingCard, Note, Pill, SectionLabel, StateCard, kit, page } from '../../src/features/money/ui';
import { useConnectionStatus } from '../../src/services/connection';
import { friendlyError, isNotAvailableError } from '../../src/services/vendorApi/http';
import {
  STAR_LEVELS,
  averageText,
  barPercent,
  filledStars,
  ratingLabel,
  reviewCountText,
  reviewsApi,
  type ReviewsData,
  type VendorReview,
} from '../../src/services/vendorApi/reviews';
import { BorderRadii, Colors, Spacing } from '../../src/theme/tokens';
import { FontFamily, TypeScale } from '../../src/theme/typography';

/** Five star glyphs as plain text, so they never depend on an icon font. */
function Stars({ filled, size = 16 }: { filled: number; size?: number }) {
  return (
    <View style={s.stars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[1, 2, 3, 4, 5].map(n => (
        <Text key={n} style={{ fontSize: size, lineHeight: size + 4, color: n <= filled ? Colors.warning : Colors.border }}>{'\u2605'}</Text>
      ))}
    </View>
  );
}

export default function ReviewsScreen() {
  const conn = useConnectionStatus();
  const [data, setData] = useState<ReviewsData | null>(null);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setUnavailable(false);
    try {
      setData(await reviewsApi.get());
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

  const summary = data?.summary;

  return (
    <ScreenShell
      header={{ title: 'Ratings and reviews', showBack: true }}
      backgroundColor={Colors.surface}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
    >
      <View style={page.body}>
        {error && !data && unavailable ? (
          <StateCard icon="time-outline" title={error} body="Reviews are not live yet. Nothing is shown." />
        ) : error && !data ? (
          <LoadFailure subject="your reviews" message={error} onRetry={() => void load()} />
        ) : !data || !summary ? (
          <LoadingCard label="Loading reviews" />
        ) : (
          <>
            {conn !== 'online' ? <Note icon="cloud-offline-outline">Showing saved data. It updates when you are back online.</Note> : null}
            {error ? <Note>Could not refresh just now. Pull down to try again.</Note> : null}

            {summary.count === 0 && data.reviews.length === 0 ? (
              <StateCard
                icon="star-outline"
                title="No reviews yet"
                body="Customers can review a product after it is delivered."
              />
            ) : (
              <>
                <Card style={s.summary}>
                  <View style={s.summaryTop} accessible accessibilityLabel={`Average ${averageText(summary.average)} out of 5, ${reviewCountText(summary.count)}`}>
                    <Text style={s.big}>{averageText(summary.average)}</Text>
                    <View style={s.summaryText}>
                      <Stars filled={filledStars(summary.average)} size={22} />
                      <Text style={kit.muted}>{reviewCountText(summary.count)}</Text>
                    </View>
                  </View>
                  {STAR_LEVELS.map(level => {
                    const n = summary.distribution[level];
                    const pct = barPercent(n, summary.count);
                    return (
                      <View key={level} style={s.barRow} accessible accessibilityLabel={`${level} star: ${reviewCountText(n)}`}>
                        <Text style={s.barLabel}>{level}</Text>
                        <View style={s.track}>
                          <View style={[s.fill, { width: `${pct}%` }]} />
                        </View>
                        <Text style={s.barCount}>{n}</Text>
                      </View>
                    );
                  })}
                </Card>
                <Note>Reviews are checked by GlowVai before they appear.</Note>

                <SectionLabel>Latest reviews</SectionLabel>
                {data.reviews.map(r => (
                  <ReviewCard key={r.reviewId} review={r} />
                ))}
              </>
            )}
          </>
        )}
      </View>
    </ScreenShell>
  );
}

function ReviewCard({ review: r }: { review: VendorReview }) {
  const by = r.displayName ? `by ${r.displayName}` : 'by a customer';
  return (
    <Card style={s.card}>
      <View accessible accessibilityLabel={ratingLabel(r.rating)}>
        <Stars filled={r.rating} />
      </View>
      {r.title ? <Text style={s.title}>{r.title}</Text> : null}
      {r.body ? <Text style={s.body} numberOfLines={4}>{r.body}</Text> : null}
      <View style={s.byRow}>
        <Text style={kit.muted}>{by}</Text>
        {r.verifiedPurchase ? <Pill label="Verified purchase" tone="success" /> : null}
      </View>
      {r.productTitle ? <Text style={s.product} numberOfLines={2}>{r.productTitle}</Text> : null}
      {r.createdAt ? <Text style={kit.muted}>{formatDateIST(r.createdAt, { weekday: false })}</Text> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  stars: { flexDirection: 'row', gap: 2 },
  summary: { gap: Spacing.sm },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg, marginBottom: Spacing.xs },
  summaryText: { gap: 2 },
  big: { fontFamily: FontFamily.bold, fontSize: 44, lineHeight: 52, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  barLabel: { ...TypeScale.caption, color: Colors.textSecondary, width: 12, textAlign: 'right', fontVariant: ['tabular-nums'] },
  track: { flex: 1, height: 8, borderRadius: BorderRadii.pill, backgroundColor: Colors.surface, overflow: 'hidden' },
  fill: { height: 8, borderRadius: BorderRadii.pill, backgroundColor: Colors.warning },
  barCount: { ...TypeScale.caption, color: Colors.textSecondary, width: 28, textAlign: 'right', fontVariant: ['tabular-nums'] },
  card: { gap: 6 },
  title: { ...TypeScale.bodyStrong, color: Colors.textPrimary },
  body: { ...TypeScale.body, color: Colors.textSecondary },
  byRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm },
  product: { ...TypeScale.caption, fontFamily: FontFamily.medium, color: Colors.textPrimary },
});
