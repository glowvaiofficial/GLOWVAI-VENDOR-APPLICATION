/**
 * Two steps in one block: the mobile number, then the 6-digit SMS code. `mode="signin"` signs in with the number
 * (app/(auth)/login.tsx); `mode="link"` attaches the number to the signed-in store account (Sign-in and security).
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Banner, Button, LinkButton, TextField, SellerColors as C, S } from './kit';
import {
  OTP_LENGTH, PhoneAuthError, hasPendingCode, indianE164, linkPhoneWithCode, maskedPhone, onAutoReadCode, otpCodeOf, resendSecondsFor, resendWaitLeft, sendPhoneCode, signInWithPhoneCode,
  LINK_RESEND_SECONDS, hasPendingLinkCode, linkResendWaitLeft, sendLinkCode,
} from './phoneAuth';
import { ARRIVAL_HINT, alreadySentNotice, throttleCopy } from './otpGuard';

export function PhoneCodeFlow({ mode, onDone, submitLabel }: { mode: 'signin' | 'link'; onDone: (maskedNumber?: string) => void; submitLabel: string }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [e164, setE164] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const sending = useRef(false);
  const confirming = useRef(false);
  const earlyRead = useRef<{ number: string; code: string } | null>(null); // read before the code step opened
  const [fieldError, setFieldError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const pending = (n: string) => (mode === 'link' ? hasPendingLinkCode(n) : hasPendingCode(n));
  const resendSecs = (n: string) => (mode === 'link' ? LINK_RESEND_SECONDS : resendSecondsFor(n));
  const waitLeft = (n: string) => (mode === 'link' ? linkResendWaitLeft(n) : resendWaitLeft(n));

  const send = async (number: string, resend = false) => {
    if (sending.current) return; // a second tap while a send is running does nothing
    sending.current = true;
    earlyRead.current = null;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const outcome = mode === 'link' ? await sendLinkCode(number, { resend }) : await sendPhoneCode(number, { resend });
      if (outcome === 'already-sent' && !pending(number)) throw new PhoneAuthError(throttleCopy());
      setE164(number);
      setWait(outcome === 'sent' ? resendSecs(number) : waitLeft(number));
      if (outcome === 'already-sent') setNotice(alreadySentNotice(maskedPhone(number)));
      const early = earlyRead.current;
      earlyRead.current = null;
      if (early && early.number === number) {
        setCode(early.code);
        void confirmCode(number, early.code);
      }
    } catch (e) {
      // A failed send never opens the code step: keep the typed number and show the banner (a throttle included).
      if (!resend) setE164(null);
      setError(e instanceof PhoneAuthError ? e.message : 'We could not send the code. Try again.');
    } finally {
      sending.current = false;
      if (!confirming.current) setBusy(false);
    }
  };

  // For a person who already got an SMS: go straight to typing it (no new send).
  const haveCode = () => {
    const n = indianE164(phone);
    if (!n) return setFieldError('Enter your mobile number first, then tap "I already have a code".');
    setFieldError('');
    setError('');
    setNotice('');
    setE164(n);
    setWait(waitLeft(n));
  };

  const submitPhone = () => {
    const n = indianE164(phone);
    if (!n) return setFieldError('Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.');
    setFieldError('');
    if (!busy) void send(n);
  };

  const confirmCode = async (number: string, c: string) => {
    setFieldError('');
    confirming.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'signin') await signInWithPhoneCode(number, c);
      else await linkPhoneWithCode(number, c);
      onDone(maskedPhone(number));
    } catch (e) {
      setError(e instanceof PhoneAuthError ? e.message : 'We could not check the code. Try again.');
      if (e instanceof PhoneAuthError && e.restart) {
        setE164(null);
        setCode('');
      }
      setBusy(false);
    } finally {
      confirming.current = false;
    }
  };

  const submitCode = () => {
    const c = otpCodeOf(code);
    if (!c || !e164) return setFieldError(`Enter the ${OTP_LENGTH}-digit code from the SMS.`);
    if (busy || confirming.current) return;
    void confirmCode(e164, c);
  };

  // The phone read the SMS by itself: fill the box and confirm exactly like a manual confirm.
  const autoRead = useRef<(number: string, c: string) => void>(() => undefined);
  autoRead.current = (number, c) => {
    if (sending.current && e164 !== number) earlyRead.current = { number, code: c };
    if (!e164 || e164 !== number || busy || confirming.current) return;
    setCode(c);
    void confirmCode(number, c);
  };
  useEffect(() => onAutoReadCode((number, c) => autoRead.current(number, c)), []);

  return (
    <View>
      {error ? <Banner tone="error" message={error} /> : null}
      {notice && !error ? <Banner tone="info" message={notice} /> : null}
      {!e164 ? (
        <>
          <TextField
            label="Mobile number"
            prefix="+91"
            placeholder="98765 43210"
            value={phone}
            onChangeText={v => {
              setPhone(v.replace(/[^\d+ ]/g, '').slice(0, 16));
              setError('');
            }}
            error={fieldError}
            helper={mode === 'signin' ? undefined : 'We send a 6-digit code by SMS.'}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            returnKeyType="go"
            onSubmitEditing={submitPhone}
            maxLength={16}
            testID="phone-number"
            last
          />
          <View style={st.gap} />
          <Button label="Send code" onPress={submitPhone} loading={busy} disabled={busy} testID="phone-send" />
          <View style={st.row}>
            <LinkButton label="I already have a code" onPress={haveCode} testID="phone-have-code" />
          </View>
        </>
      ) : (
        <>
          <TextField
            label={`Code sent to ${maskedPhone(e164)}`}
            placeholder="6-digit code"
            value={code}
            onChangeText={v => {
              setCode(v.replace(/[^\d ]/g, '').slice(0, 7));
              setError('');
            }}
            error={fieldError}
            keyboardType="number-pad"
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
            returnKeyType="go"
            onSubmitEditing={submitCode}
            maxLength={7}
            testID="phone-code"
            last
          />
          <View style={st.gap} />
          <Button label={submitLabel} onPress={submitCode} loading={busy} testID="phone-confirm" />
          <View style={st.row}>
            <LinkButton label={wait > 0 ? `Resend in ${wait}s` : 'Resend code'} onPress={() => (wait > 0 || busy ? undefined : void send(e164, true))} testID="phone-resend" />
            <LinkButton
              label="Change number"
              onPress={() => {
                setE164(null);
                setCode('');
                setError('');
                setNotice('');
                setFieldError('');
              }}
              testID="phone-change"
            />
          </View>
          {busy || pending(e164) ? <Text style={st.note}>{ARRIVAL_HINT}</Text> : null}
          <Text style={st.note}>The code is valid for a few minutes. Never share it with anyone.</Text>
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  gap: { height: S.lg },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: S.md },
  note: { fontSize: 13, lineHeight: 19, color: C.textMuted, marginTop: S.sm },
});
