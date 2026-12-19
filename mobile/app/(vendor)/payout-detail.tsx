/**
 * Settlements: this store's own payouts from GET /api/vendor/settlements, and one payout with the orders inside it from
 * GET /api/vendor/settlements/{id} (opened with ?id=). The UTR and paid date show only once GlowVai has paid it.
 * File: mobile/app/(vendor)/payout-detail.tsx
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import LoadFailure from '../../src/features/money/LoadFailure';
import { formatDateIST, formatINR } from '../../src/features/money/format';
import { Button, Card, InfoRow, LinkRow, LoadingCard, Note, Pill, SectionLabel, StateCard, page } from '../../src/features/money/ui';
import { SupportContactActions } from '../../src/features/support/contact';
import { friendlyError } from '../../src/services/vendorApi/http';
import { moneyApi, payoutStatusLabel, payoutStatusTone, type Settlement, type SettlementOrder } from '../../src/services/vendorApi/money';
import { Colors } from '../../src/theme/tokens';

export default function SettlementsScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <Detail id={String(id)} /> : <List />;
}

function List() {
  const router = useRouter();
  const [rows, setRows] = useState<Settlement[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const r = await moneyApi.settlements();
      setRows(r.settlements);
      setNext(r.nextCursor);
    } catch (err) {
      setError(friendlyError(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    if (!next) return;
    setMore(true);
    try {
      const r = await moneyApi.settlements(next);
      setRows(prev => [...(prev ?? []), ...r.settlements]);
      setNext(r.nextCursor);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setMore(false);
    }
  };

  return (
    <ScreenShell
      header={{ title: 'Settlements', showBack: true }}
      backgroundColor={Colors.surface}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={Colors.primary} />}
    >
      <View style={page.body}>
        {error && !rows ? (
          <LoadFailure subject="your payouts" message={error} onRetry={() => void load()} />
        ) : !rows ? (
          <LoadingCard label="Loading your payouts" />
        ) : rows.length === 0 ? (
          <StateCard icon="swap-horizontal-outline" title="No payouts yet" body="When GlowVai prepares a payout for your delivered orders, it shows here with its period and amount.">
            <SupportContactActions subject="Payout question" />
          </StateCard>
        ) : (
          <>
            <Card padded={false}>
              {rows.map((r, i) => (
                <LinkRow
                  key={r.id}
                  label={`${formatINR(r.netPayout)} · ${r.period || r.id}`}
                  detail={`${payoutStatusLabel(r.status)}${r.paidAt ? ` on ${formatDateIST(r.paidAt, { weekday: false })}` : ''} · ${r.orderCount} ${r.orderCount === 1 ? 'order' : 'orders'}`}
                  icon="swap-horizontal-outline"
                  onPress={() => router.push({ pathname: '/(vendor)/payout-detail', params: { id: r.id } })}
                  last={i === rows.length - 1}
                />
              ))}
            </Card>
            {error ? <Note>{error}</Note> : null}
            {next ? <Button label="Show more" variant="secondary" onPress={() => void loadMore()} loading={more} /> : null}
          </>
        )}
        <Note>The app does not hold your bank account number. Payouts go to the account on record with GlowVai.</Note>
      </View>
    </ScreenShell>
  );
}

function Detail({ id }: { id: string }) {
  const [data, setData] = useState<{ settlement: Settlement; orders: SettlementOrder[]; total: number; truncated: boolean } | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const r = await moneyApi.settlement(id);
      if (!r.settlement) setMissing(true);
      else setData({ settlement: r.settlement, orders: r.orders, total: r.ordersTotal, truncated: r.ordersTruncated });
    } catch (err) {
      setError(friendlyError(err));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const st = data?.settlement;
  return (
    <ScreenShell header={{ title: 'Payout', showBack: true }} backgroundColor={Colors.surface}>
      <View style={page.body}>
        {missing ? (
          <StateCard icon="alert-circle-outline" title="We could not find that payout" />
        ) : error && !data ? (
          <LoadFailure subject="this payout" message={error} onRetry={() => void load()} />
        ) : !st || !data ? (
          <LoadingCard label="Loading this payout" />
        ) : (
          <>
            <Card padded={false}>
              <InfoRow label="Amount paid to you" value={formatINR(st.netPayout, { alwaysPaise: true })} />
              <InfoRow label="Status" value={payoutStatusLabel(st.status)} right={<Pill label={payoutStatusLabel(st.status)} tone={payoutStatusTone(st.status)} />} />
              <InfoRow label="Period" value={st.period || 'Not stated'} />
              <InfoRow label="Order value in this payout" value={formatINR(st.gross, { alwaysPaise: true })} />
              {st.commission > 0 ? <InfoRow label="GlowVai commission" value={formatINR(st.commission, { alwaysPaise: true })} /> : null}
              {st.status === 'RELEASED' ? (
                <>
                  <InfoRow label="UTR (bank reference)" value={st.utr ?? 'Not recorded'} mono muted={!st.utr} />
                  <InfoRow label="Paid on" value={st.paidAt ? formatDateIST(st.paidAt) : 'Date not recorded'} muted={!st.paidAt} last />
                </>
              ) : (
                <InfoRow label="Paid on" value="Not paid yet" muted last />
              )}
            </Card>
            <SectionLabel>Orders in this payout</SectionLabel>
            {data.orders.length === 0 ? (
              <StateCard icon="receipt-outline" title="No orders to show" body="The orders for this payout could not be matched to your store." />
            ) : (
              <Card padded={false}>
                {data.orders.map((o, i) => (
                  <InfoRow
                    key={o.orderId}
                    label={`Order ${o.orderId}${o.deliveredAt ? ` · ${formatDateIST(o.deliveredAt, { weekday: false })}` : ''}`}
                    value={`${formatINR(o.itemsValue, { alwaysPaise: true })} · ${o.itemCount} ${o.itemCount === 1 ? 'item' : 'items'}`}
                    last={i === data.orders.length - 1}
                  />
                ))}
              </Card>
            )}
            {data.truncated ? <Note>{`Showing the first ${data.orders.length} of ${data.total} orders.`}</Note> : null}
            <Note>For a question about this payout, contact GlowVai support.</Note>
            <SupportContactActions subject={`Payout question ${st.id}`} />
          </>
        )}
      </View>
    </ScreenShell>
  );
}
