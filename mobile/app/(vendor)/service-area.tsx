/**
 * Delivery pincodes (parity with the website Profile editor): the pincodes the store delivers to, saved with
 * PATCH /api/vendor/profile { servicePincodes }. When GlowVai has locked the field it shows "Set by the GlowVai team".
 * File: mobile/app/(vendor)/service-area.tsx
 */
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import { Badge, Button, Card, ErrorState, Input, SectionTitle, SkeletonCards, Toast, useToast } from '../../src/ui';
import { LOCKED_COPY, isLocked, parsePincodes, pincodeError } from '../../src/features/profile/storeSettings';
import { accountApi, loadVendorMe, useVendorMe } from '../../src/services/vendorApi/account';
import { friendlyError } from '../../src/services/vendorApi/http';
import { Colors, Layout, Spacing } from '../../src/theme/tokens';
import { TypeScale } from '../../src/theme/typography';

const VALID = /^[1-9]\d{5}$/;

export default function ServiceAreaScreen() {
  const router = useRouter();
  const { me, loading, error, refresh } = useVendorMe();
  const toast = useToast();
  const app = me?.vendor.application ?? null;
  const [text, setText] = useState('');
  const [seeded, setSeeded] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pulling, setPulling] = useState(false);
  const onPull = async () => {
    setPulling(true);
    try {
      await refresh();
    } finally {
      setPulling(false);
    }
  };

  useEffect(() => {
    if (app && !seeded) {
      setText((app.servicePincodes ?? []).join(', '));
      setSeeded(true);
    }
  }, [app, seeded]);

  const list = parsePincodes(text);
  const invalid = pincodeError(list, app?.pincode);
  const locked = isLocked(app?.lockedFields, 'servicePincodes');
  const same = !!app && list.join(',') === (app.servicePincodes ?? []).join(',');

  const save = async () => {
    if (invalid) {
      setProblem(invalid);
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      await accountApi.updateProfile({ servicePincodes: list });
      await loadVendorMe(true).catch(() => {});
      toast.show('Delivery pincodes saved');
    } catch (err) {
      setProblem(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenShell
      header={{ title: 'Delivery pincodes', subtitle: 'Where your store delivers', showBack: true }}
      keyboardAvoiding
      onRefresh={onPull}
      refreshing={pulling}
      contentContainerStyle={s.content}
    >
      <View style={s.body}>
        {!me && loading ? (
          <View style={s.loadingRow} accessibilityRole="progressbar" accessibilityLabel="Loading your store">
            <ActivityIndicator color={Colors.primary} />
            <Text style={s.loadingText}>Loading your store...</Text>
          </View>
        ) : null}
        {!me && loading ? <SkeletonCards count={1} /> : null}
        {!me && error ? <ErrorState message={error} onRetry={refresh} title="Could not load your store" /> : null}
        {app ? (
          locked ? (
            <Card style={s.gap}>
              <Text style={s.title}>{LOCKED_COPY}</Text>
              <View style={s.chips}>
                {(app.servicePincodes ?? []).map(p => (
                  <Badge key={p} label={p} tone="info" />
                ))}
              </View>
              <Button label="Contact support" variant="secondary" compact onPress={() => router.push('/(vendor)/support')} />
            </Card>
          ) : (
            <Card style={s.gap}>
              <SectionTitle title="Pincodes you deliver to" hint="Up to 20. Separate with commas or spaces." />
              <Input
                label="Pincodes"
                value={text}
                onChangeText={t => {
                  setText(t);
                  setProblem(null);
                }}
                keyboardType="numbers-and-punctuation"
                multiline
                helper={`${list.length} added. Your store pincode ${app.pincode} must be included.`}
                error={problem}
              />
              <View style={s.chips}>
                {list.map(p => (
                  <Badge key={p} label={p} tone={VALID.test(p) ? 'info' : 'danger'} />
                ))}
              </View>
              <Button label="Save pincodes" onPress={save} loading={saving} disabled={same || !!invalid} />
            </Card>
          )
        ) : null}
      </View>
      <Toast text={toast.text} />
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: Spacing.xl },
  body: { padding: Layout.gutter, gap: Layout.gap, width: '100%', maxWidth: 720, alignSelf: 'center' },
  gap: { gap: Layout.gap },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.md },
  loadingText: { ...TypeScale.body, color: Colors.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  title: { ...TypeScale.title, color: Colors.textPrimary },
});
