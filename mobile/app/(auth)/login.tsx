/**
 * Store sign-in (project glowvai-38bde): mobile number + 6-digit SMS code only. A new number simply gets a new account,
 * so there is no separate sign-up step. The Firebase uid is the vendor id here and on the vendor website.
 * After sign-in the splash router (app/index.tsx) decides the next screen.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Text, View, StyleSheet, type TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { AuthFrame, Banner, Button, LinkButton, PasswordField, TextField, useDocumentTitle, SellerColors as C, S } from '../../src/features/onboarding/kit';
import { authErrorMessage, signIn } from '../../src/features/onboarding/auth';
import { validateEmail } from '../../src/features/onboarding/validation';
// temporary: remove when SMS sign-in is reliable
import { emailFallbackVisible } from '../../src/features/onboarding/emailFallback';
import { PhoneCodeFlow } from '../../src/features/onboarding/PhoneCodeFlow';
import { authReady } from '../../src/services/session';
import { clearVendorMe } from '../../src/services/vendorApi/account';

export default function LoginScreen() {
  const router = useRouter();
  useDocumentTitle('Sign in');

  // temporary: remove when SMS sign-in is reliable
  const [useEmail, setUseEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const passwordRef = useRef<TextInput>(null);
  const emailError = validateEmail(email);
  const passwordError = password ? '' : 'Enter your password';
  const submitEmail = async () => {
    setShowAll(true);
    if (emailError || passwordError || busy) return;
    setBusy(true);
    setError('');
    try {
      await signIn(email, password);
      clearVendorMe();
      router.replace('/'); // the splash router applies the email-verified routing
    } catch (e) {
      setError(authErrorMessage(e));
      setBusy(false);
    }
  };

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
      lead={useEmail ? 'Use the email and password of your GlowVai Seller account.' : 'Use your mobile number. We send a 6-digit code by SMS.'}
      testID="login"
      below={<Text style={st.newHere}>New to GlowVai? Enter your number above and we will set up your store.</Text>}
    >
      {useEmail && emailFallbackVisible() ? (
        <>
          {error ? <Banner tone="error" message={error} /> : null}
          <TextField
            label="Email"
            placeholder="name@example.com"
            value={email}
            onChangeText={v => {
              setEmail(v.replace(/\s/g, ''));
              setError('');
            }}
            error={showAll ? emailError : ''}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="username"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            maxLength={120}
            testID="login-email"
          />
          <PasswordField
            ref={passwordRef}
            label="Password"
            placeholder="Your password"
            value={password}
            onChangeText={v => {
              setPassword(v);
              setError('');
            }}
            error={showAll ? passwordError : ''}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submitEmail}
            maxLength={128}
            last
            testID="login-password"
          />
          <View style={st.forgot}>
            <LinkButton label="Forgot password?" onPress={() => router.push({ pathname: '/(auth)/forgot-password', params: email ? { email } : {} })} testID="login-forgot" />
          </View>
          <Button label="Sign in" onPress={submitEmail} loading={busy} testID="login-submit" />
          <View style={st.switchRow}>
            <LinkButton label="Use my mobile number instead" onPress={() => { setUseEmail(false); setError(''); }} testID="login-use-phone" />
          </View>
        </>
      ) : (
        <>
          <PhoneCodeFlow
            mode="signin"
            submitLabel="Sign in"
            onDone={() => {
              clearVendorMe();
              router.replace('/');
            }}
          />
          {emailFallbackVisible() ? (
            <View style={st.switchRow}>
              <LinkButton label="Sign in with email instead" onPress={() => setUseEmail(true)} testID="login-use-email" />
            </View>
          ) : null}
        </>
      )}
    </AuthFrame>
  );
}

const st = StyleSheet.create({
  forgot: { alignItems: 'flex-end', marginTop: S.xs, marginBottom: S.md, marginRight: -S.sm },
  switchRow: { alignItems: 'center', marginTop: S.md },
  newHere: { fontSize: 14, lineHeight: 20, color: C.textSecondary, textAlign: 'center' },
});
