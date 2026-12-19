/**
 * Stores: one sign-in runs one store. Shows this store's name and approval status (from the shared GET /api/vendor/me
 * copy) and how to apply for another store: sign out, then register with a different email or phone number.
 * File: mobile/app/(vendor)/multi-store.tsx
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import ScreenShell from '../../src/components/ScreenShell';
import LoadFailure from '../../src/features/money/LoadFailure';
import { stateView } from '../../src/features/profile/account';
import { Button, Card, InfoRow, LoadingCard, Note, Pill, SectionLabel, kit, page } from '../../src/features/money/ui';
import { useVendorMe } from '../../src/services/vendorApi/account';
import { signOutVendor } from '../../src/services/session';
import { Colors, Spacing } from '../../src/theme/tokens';

export default function MultiStoreScreen() {
  const router = useRouter();
  const { me, loading, error, refresh } = useVendorMe();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const applyAnother = async () => {
    setBusy(true);
    await signOutVendor();
    router.replace('/(auth)/register');
  };

  const v = me ? stateView(me.vendor.state) : null;
  const storeName = me?.vendor.application?.storeName || 'Your store';

  return (
    <ScreenShell header={{ title: 'Stores', showBack: true }} backgroundColor={Colors.surface}>
      <View style={page.body}>
        <Note>Each sign-in runs one store. To run another store, apply for it with a different email or phone number.</Note>

        <SectionLabel>This store</SectionLabel>
        {error && !me ? (
          <LoadFailure subject="your store details" message={error} onRetry={() => void refresh()} />
        ) : !me || !v ? (
          <LoadingCard label={loading ? 'Loading your store' : 'Loading'} />
        ) : (
          <Card padded={false}>
            <InfoRow label="Store" value={storeName} />
            <View style={s.status}>
              <Text style={kit.body}>Approval status</Text>
              <Pill label={v.label} tone={v.tone} />
            </View>
          </Card>
        )}

        <SectionLabel>Another store</SectionLabel>
        <Card style={{ gap: Spacing.md }}>
          {confirm ? (
            <>
              <Text style={kit.body}>
                You will be signed out of this store on this device, and the sign-up screen opens. Sign back in with this store's details any time.
              </Text>
              <View style={s.twoCol}>
                <Button label="Cancel" variant="secondary" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
                <Button label="Continue" onPress={() => void applyAnother()} loading={busy} style={{ flex: 1 }} />
              </View>
            </>
          ) : (
            <>
              <Text style={kit.body}>Every store has its own application and its own GlowVai approval.</Text>
              <Button label="Apply for another store" icon="storefront-outline" onPress={() => setConfirm(true)} />
            </>
          )}
        </Card>
      </View>
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md, padding: Spacing.lg },
  twoCol: { flexDirection: 'row', gap: Spacing.md },
});
