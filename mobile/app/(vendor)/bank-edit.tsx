/**
 * Bank account (PRD screen 24): the store adds or replaces its own payout account.
 * The full account number goes to the server only (PUT /api/vendor/payout-account); this screen shows
 * the last 4 digits and a masked IFSC afterwards, never the full number.
 */
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import { Button, Card, ErrorCard, InfoRow, LoadingCard, Note, page } from '../../src/features/money/ui';
import { Input, Toast, useToast } from '../../src/ui';
import { EMPTY_PAYOUT, payoutBody, payoutProblem, type PayoutDraft } from '../../src/features/profile/payoutForm';
import { accountApi, loadVendorMe, useVendorMe } from '../../src/services/vendorApi/account';
import { friendlyError } from '../../src/services/vendorApi/http';
import { Colors, Spacing } from '../../src/theme/tokens';
import { FontFamily, TypeScale } from '../../src/theme/typography';

export default function BankAccountScreen() {
  const router = useRouter();
  const { me, loading, error, refresh } = useVendorMe();
  const bank = me?.vendor.application?.bank ?? null;

  const toast = useToast();
  const [draft, setDraft] = useState<PayoutDraft>(EMPTY_PAYOUT);
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof PayoutDraft) => (v: string) => {
    setDraft(d => ({ ...d, [k]: v }));
    setProblem(null);
  };
  const showForm = me && (!bank || editing);

  const save = async () => {
    const err = payoutProblem(draft);
    if (err) {
      setProblem(err);
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      await accountApi.savePayoutAccount(payoutBody(draft));
      await loadVendorMe(true).catch(() => {});
      setDraft(EMPTY_PAYOUT);
      setEditing(false);
      toast.show('Payout account saved');
    } catch (e) {
      setProblem(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenShell header={{ title: 'Bank account', showBack: true }} backgroundColor={Colors.canvas} keyboardAvoiding>
      <View style={page.body}>
        {!me && loading ? <LoadingCard label="Loading your payout account" /> : null}
        {!me && error ? <ErrorCard title="Could not load your bank account" message={error} onRetry={refresh} /> : null}

        {me && bank && !editing ? (
          <>
            <Card padded={false}>
              <View style={s.head}>
                <Text style={s.bank} numberOfLines={2}>
                  {bank.bankName || 'Payout account'}
                </Text>
                {bank.accLast4 ? <Text style={s.sub}>Account ending in {bank.accLast4}</Text> : null}
              </View>
              <InfoRow label="Account holder" value={bank.holderName} />
              {bank.accLast4 ? <InfoRow label="IFSC" value={bank.ifscMasked} mono /> : null}
              {bank.accLast4 ? <InfoRow label="Account number" value={`•••• ${bank.accLast4}`} mono last={!bank.upiVpa} /> : null}
              {bank.upiVpa ? <InfoRow label="UPI ID" value={bank.upiVpa} mono last /> : null}
            </Card>
            <Button label="Change payout account" variant="secondary" icon="create-outline" onPress={() => setEditing(true)} />
          </>
        ) : null}

        {showForm ? (
          <Card style={{ gap: Spacing.md }}>
            <Text style={s.title}>{bank ? 'Change your payout account' : 'Add your payout account'}</Text>
            <Text style={s.body}>Add a bank account, a UPI ID, or both. GlowVai uses this to pay you.</Text>
            <Input label="Account holder name" value={draft.holderName} onChangeText={set('holderName')} autoCapitalize="words" maxLength={120} />
            <Input label="Bank name" value={draft.bankName} onChangeText={set('bankName')} autoCapitalize="words" maxLength={120} />
            <Input label="IFSC" value={draft.ifsc} onChangeText={set('ifsc')} autoCapitalize="characters" maxLength={11} placeholder="HDFC0001234" />
            <Input label="Account number" value={draft.accountNumber} onChangeText={set('accountNumber')} keyboardType="number-pad" maxLength={20} />
            <Input label="UPI ID (optional)" value={draft.upiVpa} onChangeText={set('upiVpa')} autoCapitalize="none" autoCorrect={false} placeholder="name@okhdfc" />
            {problem ? <Text style={s.problem}>{problem}</Text> : null}
            <Button label={saving ? 'Saving…' : 'Save payout account'} icon="checkmark-circle-outline" onPress={save} disabled={saving} />
            {bank ? <Button label="Cancel" variant="secondary" onPress={() => { setEditing(false); setProblem(null); }} /> : null}
          </Card>
        ) : null}

        <Note icon="shield-checkmark-outline">
          Your full account number is kept on GlowVai's server only. This app shows just the last 4 digits.
        </Note>
      </View>
      <Toast text={toast.text} />
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  head: {
    padding: Spacing.lg,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  bank: { ...TypeScale.subtitle, fontFamily: FontFamily.semibold, color: Colors.textPrimary },
  sub: { ...TypeScale.body, color: Colors.textSecondary },
  title: { ...TypeScale.bodyStrong, color: Colors.textPrimary },
  body: { ...TypeScale.body, color: Colors.textSecondary },
  problem: { ...TypeScale.body, color: Colors.danger },
});
