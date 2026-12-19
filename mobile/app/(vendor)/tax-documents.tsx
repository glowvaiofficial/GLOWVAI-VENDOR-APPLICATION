/**
 * Monthly statement (this route was "Tax documents"; the path stays so links keep working). From GET /api/vendor/statement:
 * orders delivered, gross sales, returns, net and payouts received for one India-time month. GlowVai adds no tax to customer
 * bills, so there are no GST or TCS figures here.
 * File: mobile/app/(vendor)/tax-documents.tsx
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import LoadFailure from '../../src/features/money/LoadFailure';
import { formatINR } from '../../src/features/money/format';
import { Button, Card, InfoRow, LoadingCard, Note, SectionLabel, StateCard, page } from '../../src/features/money/ui';
import { friendlyError } from '../../src/services/vendorApi/http';
import { canGoForward, moneyApi, monthLabel, monthOf, shiftMonth, type Statement } from '../../src/services/vendorApi/money';
import { Colors, Spacing } from '../../src/theme/tokens';

export default function MonthlyStatementScreen() {
  const [month, setMonth] = useState(() => monthOf(Date.now()));
  const [data, setData] = useState<Statement | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    setData(null);
    try {
      setData(await moneyApi.statement(month));
    } catch (err) {
      setError(friendlyError(err));
    }
  }, [month]);
  useEffect(() => {
    void load();
  }, [load]);

  const empty = data && data.ordersDelivered === 0 && data.returnCount === 0 && data.payoutsReceived.count === 0;
  return (
    <ScreenShell header={{ title: 'Monthly statement', showBack: true }} backgroundColor={Colors.surface}>
      <View style={page.body}>
        <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
          <Button label="Earlier" icon="chevron-back" variant="secondary" onPress={() => setMonth(m => shiftMonth(m, -1))} style={{ flex: 1 }} />
          <Button label="Later" icon="chevron-forward" variant="secondary" disabled={!canGoForward(month, Date.now())} onPress={() => setMonth(m => shiftMonth(m, 1))} style={{ flex: 1 }} />
        </View>
        <SectionLabel>{monthLabel(month)}</SectionLabel>
        {error ? (
          <LoadFailure subject="this statement" message={error} onRetry={() => void load()} />
        ) : !data ? (
          <LoadingCard label="Loading your statement" />
        ) : empty ? (
          <StateCard icon="document-text-outline" title="No activity this month" body="Delivered orders, returns and payouts for this month appear here." />
        ) : (
          <>
            <Card padded={false}>
              <InfoRow label="Orders delivered" value={String(data.ordersDelivered)} />
              <InfoRow label="Gross sales (item value)" value={formatINR(data.grossSales, { alwaysPaise: true })} />
              <InfoRow label={`Returns and refunds (${data.returnCount})`} value={data.returns > 0 ? `-${formatINR(data.returns, { alwaysPaise: true })}` : formatINR(0)} />
              <InfoRow label="Net sales" value={formatINR(data.netSales, { alwaysPaise: true })} last />
            </Card>
            <SectionLabel>Payouts received</SectionLabel>
            <Card padded={false}>
              <InfoRow label="Payouts paid this month" value={String(data.payoutsReceived.count)} />
              <InfoRow label="Amount paid to you" value={formatINR(data.payoutsReceived.netPaid, { alwaysPaise: true })} last={data.payoutsReceived.commission <= 0} />
              {data.payoutsReceived.commission > 0 ? <InfoRow label="GlowVai commission on those payouts" value={formatINR(data.payoutsReceived.commission, { alwaysPaise: true })} last /> : null}
            </Card>
            {data.truncated ? <Note>This statement is based on your most recent records and may be incomplete for busy months.</Note> : null}
          </>
        )}
        <Note>{data?.taxNote ?? 'GlowVai does not add tax to customer bills, so this statement has no GST or TCS lines.'}</Note>
      </View>
    </ScreenShell>
  );
}
