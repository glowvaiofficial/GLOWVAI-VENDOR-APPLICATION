/**
 * Honest placeholder for features that are not connected yet (PRD 13.3). Says so plainly
 * and points to what the vendor can do today. No sample figures.
 * File: mobile/src/features/catalog/ComingLater.tsx
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import ScreenShell from '../../components/ScreenShell';
import { Colors, Spacing as S } from '../../theme/tokens';
import { TypeScale } from '../../theme/typography';
import { useDocumentTitle } from '../onboarding/kit';
import { Button } from '../../ui';
import { cardStyle } from './ui';

export default function ComingLater({
  title,
  message,
  heading: _heading,
  icon = 'time-outline',
  action = null,
}: {
  title: string;
  message: string;
  heading?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Where to go instead. Pass null for no button. */
  action?: { label: string; route: string } | null;
}) {
  const router = useRouter();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(vendor)/home'));
  useDocumentTitle(title);
  return (
    <ScreenShell header={{ title, showBack: true }} backgroundColor={Colors.surface}>
      <View style={s.wrap}>
        <View style={[cardStyle, s.card]}>
          <View style={s.icon}>
            <Ionicons name={icon} size={26} color={Colors.primary} />
          </View>
          <Text accessibilityRole="header" style={s.heading}>Coming soon</Text>
          <Text style={s.body}>{message}</Text>
          <Button label="Back" icon="arrow-back" onPress={goBack} style={s.btn} />
          {action && action.route !== '/(vendor)/home' ? (
            <Button label={action.label} variant="secondary" onPress={() => router.push(action.route as any)} style={s.btn2} />
          ) : null}
        </View>
      </View>
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  wrap: { padding: S.lg, alignItems: 'center' },
  card: { padding: S.lg, alignItems: 'center', width: '100%', maxWidth: 480 },
  icon: { width: 56, height: 56, borderRadius: 16, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginBottom: S.sm },
  heading: { ...TypeScale.title, color: Colors.textPrimary, marginBottom: S.xs },
  body: { ...TypeScale.body, color: Colors.textSecondary, textAlign: 'center' },
  btn: { marginTop: S.md, alignSelf: 'stretch' },
  btn2: { marginTop: S.sm, alignSelf: 'stretch' },
});
