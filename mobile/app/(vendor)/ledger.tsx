/**
 * Ledger: sales, returns and payouts in time order with a running balance, from GET /api/vendor/ledger. Only figures
 * that exist in GlowVai's records are shown. Commission appears only on a payout, where GlowVai saved it.
 * File: mobile/app/(vendor)/ledger.tsx
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import LoadFailure from '../../src/features/money/LoadFailure';
import { formatDateIST, formatINR } from '../../src/features/money/format';
import { Button, Card, InfoRow, LoadingCard, Note, SectionLabel, Segmented, StateCard, kit, page } from '../../src/features/money/ui';
import { friendlyError } from '../../src/services/vendorApi/http';
import { entryLabel, lastDays, moneyApi, type LedgerEntry, type LedgerPage } from '../../src/services/vendorApi/money';
import { Colors, Spacing } from '../../src/theme/tokens';
import { FontFamily } from '../../src/theme/typography';

type Span = '7' | '30' | '90';

export default function LedgerScreen() {
  const [span, setSpan] = useState<Span>('30');
  const [data, setData] = useState<LedgerPage | null>(null);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setData(null);
    try {
      const w = lastDays(Number(span), Date.now());
      const r = await moneyApi.ledger(w.from, w.to);
      setData(r);
      setEntries(r.entries);
    } catch (err) {
      setError(friendlyError(err));
    }
  }, [span]);
  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    if (!data?.nextCursor) return;
    setMore(true);
    try {
      const r = await moneyApi.ledger(data.fromDay, data.toDay, data.nextCursor);
      setEntries(prev => [...prev, ...r.entries]);
      setData({ ...data, nextCursor: r.nextCursor });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setMore(false);
    }
  };

  return (
    <ScreenShell header={{ title: 'Ledger', showBack: true }} backgroundColor={Colors.surface}>
      <View style={page.body}>
        <Segmented<Span>
          label="Period"
          value={span}
          onChange={setSpan}
          options={[{ key: '7', label: '7 days' }, { key: '30', label: '30 days' }, { key: '90', label: '90 days' }]}
        />
        {error && !data ? (
          <LoadFailure subject="your ledger" message={error} onRetry={() => void load()} />
        ) : !data ? (
          <LoadingCard label="Loading your ledger" />
        ) : (
          <>
            <Card padded={false}>
              <InfoRow label="Balance at the start" value={formatINR(data.openingBalance, { alwaysPaise: true })} />
              <InfoRow label="Sales" value={formatINR(data.totals.sales, { alwaysPaise: true })} />
              <InfoRow label="Returns and refunds" value={data.totals.returns > 0 ? `-${formatINR(data.totals.returns, { alwaysPaise: true })}` : formatINR(0)} />
              <InfoRow label="Paid to you" value={formatINR(data.totals.paidOut, { alwaysPaise: true })} />
              {data.totals.commission > 0 ? <InfoRow label="GlowVai commission on those payouts" value={formatINR(data.totals.commission, { alwaysPaise: true })} /> : null}
              <InfoRow label="Balance at the end" value={formatINR(data.closingBalance, { alwaysPaise: true })} last />
            </Card>
            <SectionLabel>Entries</SectionLabel>
            {entries.length === 0 ? (
              <StateCard icon="receipt-outline" title="No entries in this period" body="Delivered orders, refunds and payouts appear here as they happen." />
            ) : (
              <Card padded={false}>
                {entries.map((e, i) => (
                  <View key={e.id} style={[s.row, i < entries.length - 1 && s.divider]} accessible accessibilityLabel={`${entryLabel(e)}, ${formatINR(e.amount)}, balance ${formatINR(e.balance)}`}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.title}>{entryLabel(e)}</Text>
                      <Text style={kit.muted}>
                        {formatDateIST(e.at, { weekday: false })}
                        {e.dateApproximate ? ' (date approximate)' : ''}
                      </Text>
                      {e.type === 'PAYOUT' ? (
                        <Text style={kit.muted}>
                          {e.utr ? `UTR ${e.utr}` : 'UTR not recorded'}
                          {e.netPaid !== null ? ` · paid ${formatINR(e.netPaid)}` : ''}
                          {e.commission ? ` · commission ${formatINR(e.commission)}` : ''}
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[s.amount, e.amount < 0 && { color: Colors.textSecondary }]}>{e.amount > 0 ? '+' : ''}{formatINR(e.amount)}</Text>
                      <Text style={kit.muted}>Balance {formatINR(e.balance)}</Text>
                    </View>
                  </View>
                ))}
              </Card>
            )}
            {error ? <Note>{error}</Note> : null}
            {data.nextCursor ? <Button label="Show more" variant="secondary" onPress={() => void loadMore()} loading={more} /> : null}
            {data.truncated ? <Note>This ledger is based on your most recent records and may be missing older ones.</Note> : null}
            <Note>Balance is your sales, less refunds, less what GlowVai has already settled. GlowVai adds no tax to customer bills.</Note>
          </>
        )}
      </View>
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.md, padding: Spacing.lg, alignItems: 'flex-start' },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  title: { fontFamily: FontFamily.semibold, fontSize: 15, color: Colors.textPrimary },
  amount: { fontFamily: FontFamily.bold, fontSize: 16, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
});
