/**
 * Create a store account with a mobile number and an SMS code (same flow as sign-in: a new number gets a new account).
 * On success the splash router (app/index.tsx) sends a new account to the store application.
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AuthFrame, AuthLinkRow, useDocumentTitle, SellerColors as C, S } from '../../src/features/onboarding/kit';
import { PhoneCodeFlow } from '../../src/features/onboarding/PhoneCodeFlow';
import { clearVendorMe } from '../../src/services/vendorApi/account';
import { FontFamily } from '../../src/theme/typography';

const CHECKLIST = [
  'Your store address, and the pincodes you deliver to',
  'PAN, and your GSTIN if your business is GST-registered',
  'Bank account holder name, IFSC and the last 4 digits of the account number',
];

export default function RegisterScreen() {
  const router = useRouter();
  useDocumentTitle('Create account');

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(auth)/login'));

  return (
    <AuthFrame
      title="Create your store account"
      lead="Use your mobile number. We send a 6-digit code by SMS."
      onBack={goBack}
      testID="register"
      below={<AuthLinkRow text="Already have an account?" link="Sign in" onPress={() => router.replace('/(auth)/login')} />}
    >
      <PhoneCodeFlow
        mode="signin"
        submitLabel="Create account"
        onDone={() => {
          clearVendorMe();
          router.replace('/');
        }}
      />

      <View style={st.checklist}>
        <Text style={st.checkTitle}>After this, keep these handy</Text>
        {CHECKLIST.map(item => (
          <View key={item} style={st.checkRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color={C.primary} style={st.checkIcon} />
            <Text style={st.checkText}>{item}</Text>
          </View>
        ))}
      </View>
    </AuthFrame>
  );
}

const st = StyleSheet.create({
  checklist: { marginTop: S.xl, paddingTop: S.lg, borderTopWidth: 1, borderTopColor: C.border },
  checkTitle: { fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 21, color: C.textPrimary, marginBottom: S.sm },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: S.sm },
  checkIcon: { marginRight: S.sm, marginTop: 2 },
  checkText: { flex: 1, fontSize: 14, lineHeight: 21, color: C.textSecondary },
});
