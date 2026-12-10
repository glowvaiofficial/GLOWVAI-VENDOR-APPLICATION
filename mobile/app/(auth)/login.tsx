/**
 * Store sign-in (project glowvai-38bde): mobile number + 6-digit SMS code only. A new number simply gets a new account,
 * so there is no separate sign-up step. The Firebase uid is the vendor id here and on the vendor website.
 * After sign-in the splash router (app/index.tsx) decides the next screen.
 */
import React, { useEffect } from 'react';
import { Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { AuthFrame, useDocumentTitle, SellerColors as C } from '../../src/features/onboarding/kit';
import { PhoneCodeFlow } from '../../src/features/onboarding/PhoneCodeFlow';
import { authReady } from '../../src/services/session';
import { clearVendorMe } from '../../src/services/vendorApi/account';

export default function LoginScreen() {
  const router = useRouter();
  useDocumentTitle('Sign in');

  // Already signed in (for example after Back): let the router decide.
  useEffect(() => {
    let active = true;
    authReady().then(user => {
      if (active && user) router.replace('/');
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthFrame
      title="Sign in to your store"
      lead="Use your mobile number. We send a 6-digit code by SMS."
      testID="login"
      below={<Text style={st.newHere}>New to GlowVai? Enter your number above and we will set up your store.</Text>}
    >
      <PhoneCodeFlow
        mode="signin"
        submitLabel="Sign in"
        onDone={() => {
          clearVendorMe();
          router.replace('/');
        }}
      />
    </AuthFrame>
  );
}

const st = StyleSheet.create({
  newHere: { fontSize: 14, lineHeight: 20, color: C.textSecondary, textAlign: 'center' },
});
