/**
 * Phone number + SMS code sign-in, and linking a phone or an email to the signed-in store account.
 *
 * One person = one Firebase uid = one vendor id, on this app and on the GlowVai vendor website. The SMS is sent and
 * checked by the GlowVai server (POST /api/auth/otp/request and /verify on the shop host, which has per-IP, per-phone
 * and daily limits). A correct code returns a Firebase custom token for the phone's account, and the app signs in with
 * it (signInWithCustomToken, JS SDK). While the shop route is off, the code is sent by the native Firebase SDK and
 * checked by the JS SDK (see nativePhoneSend.ts). Nothing here logs or stores the number or the code.
 */
import {
  EmailAuthProvider,
  linkWithCredential,
  PhoneAuthProvider,
  sendEmailVerification,
  signInWithCredential,
  signInWithCustomToken,
  signInWithPhoneNumber,
  type ApplicationVerifier,
  type ConfirmationResult,
} from 'firebase/auth';
import { CLIENT_HEADERS, ENV } from '../../config/env';
import { getFirebaseAuth } from '../../config/firebase';
import { NATIVE_ID_TTL_MS, nativeAuthModule, sendNativeCode } from './nativePhoneSend';
import { NOT_SWITCHED_ON, PhoneAuthError, createOtpRouter, firebasePhoneError, isThrottleError, throttledError } from './phoneOtpRouting';
import { LINK_COPY, existingAccountHintFor, linkErrorCopy, parseSessionResponse, setExistingAccountHint } from './partnerLinkRules';
import { RESEND_SECONDS_FIREBASE, RESEND_SECONDS_SHOP, checkThrottleCopy, createSendGuard, throttleCopy, wrongCodeCopy, type SendOutcome } from './otpGuard';

export { PhoneAuthError };

/** The masked email of an existing store account that uses this phone applicant's number (null when none or unknown). */
export const getExistingAccountHint = (): string | null => existingAccountHintFor(getFirebaseAuth().currentUser?.uid);

export const RESEND_SECONDS = RESEND_SECONDS_SHOP;
export const OTP_LENGTH = 6;

/** "+919876543210" from a number as typed (10 digits starting 6-9, optional +91, 91 or 0 in front), or null. */
export function indianE164(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, '').replace(/^\+/, '');
  const national = digits.replace(/^(91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(national) ? `+91${national}` : null;
}

/** "+91 ••••• 3210": the screen shows the last four digits only. */
export const maskedPhone = (e164: string): string => `+91 ••••• ${e164.slice(-4)}`;

export const otpCodeOf = (input: string): string | null => {
  const d = input.replace(/\s/g, '');
  return /^\d{6}$/.test(d) ? d : null;
};

const SERVER_COPY: Record<string, { text: string; restart?: boolean }> = {
  INVALID_PHONE: { text: "That phone number doesn't look right. Check it and try again." },
  INVALID_CODE: { text: 'Enter the 6-digit code from the SMS.' },
  CODE_WRONG: { text: wrongCodeCopy() },
  CODE_EXPIRED: { text: 'This code has expired. Request a new one.', restart: true },
  TOO_MANY_ATTEMPTS: { text: 'Too many wrong codes. Request a new code.', restart: true },
  TOO_MANY_REQUESTS: { text: throttleCopy() },
  COOLDOWN: { text: 'Please wait a few seconds before asking for another code.' },
  DAILY_LIMIT: { text: 'We cannot send codes right now. Please try again in a little while.' },
  OTP_NOT_CONFIGURED: { text: 'Phone sign-in is not switched on yet. Please try again later.' },
  SIGN_IN_FAILED: { text: 'We could not sign you in. Please try again.' },
};
const GENERIC = 'Something went wrong. Please try again.';
const OFFLINE = "Can't reach GlowVai. Check your internet and try again.";

async function otpCall(path: 'request' | 'verify', body: Record<string, string>): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(`${ENV.apiUrl}/api/auth/otp/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
      body: JSON.stringify(body),
    });
  } catch {
    throw new PhoneAuthError(OFFLINE);
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (res.ok && data.ok === true) return data;
  const errorCode = typeof data.error === 'string' ? data.error : '';
  const headerWait = Number(res.headers?.get?.('Retry-After'));
  const wait = typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : Number.isFinite(headerWait) && headerWait > 0 ? headerWait : undefined;
  // Too many code requests (429 on /request), or too many checks (429 on /verify without a wrong-code lock-out).
  if (res.status === 429 && errorCode !== 'TOO_MANY_ATTEMPTS') {
    throw throttledError(path === 'request' ? throttleCopy(wait) : checkThrottleCopy(wait), wait);
  }
  if (errorCode === 'CODE_WRONG') {
    throw new PhoneAuthError(wrongCodeCopy(typeof data.attemptsLeft === 'number' ? data.attemptsLeft : undefined), false, errorCode);
  }
  const copy = SERVER_COPY[errorCode];
  throw new PhoneAuthError(copy?.text ?? GENERIC, !!copy?.restart, errorCode || undefined);
}

/**
 * Firebase's signInWithPhoneNumber needs an app verifier; the React Native JS SDK has no reCAPTCHA, so this returns a
 * placeholder token. Firebase accepts it for the test numbers set in the Firebase console only; a real number is
 * refused (auth/invalid-app-credential). Only used when the native Firebase module is not in the build.
 */
function placeholderVerifier(): ApplicationVerifier & { _reset(): void } {
  return {
    type: 'recaptcha',
    verify: async () => {
      const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      let token = '';
      for (let i = 0; i < 50; i += 1) token += chars.charAt(Math.floor(Math.random() * chars.length));
      return token;
    },
    _reset: () => undefined,
  };
}

let confirmation: { e164: string; result: ConfirmationResult } | null = null;
// Real SMS: the native Firebase SDK sent the code; the JS SDK checks it so the app's session layer is the one signed in.
let nativeSendFor: string | null = null; // the number of the latest native send (an old send's late auto-read is ignored)
let nativePending: { e164: string; verificationId: string; at: number } | null = null;

// Auto-read: the code screen listens here; when the native SDK reads the SMS by itself it gets (number, code).
type AutoReadListener = (e164: string, code: string) => void;
const autoReadListeners = new Set<AutoReadListener>();
/** Subscribe to SMS codes the phone read by itself. Returns the unsubscribe function. */
export function onAutoReadCode(listener: AutoReadListener): () => void {
  autoReadListeners.add(listener);
  return () => {
    autoReadListeners.delete(listener);
  };
}

const router = createOtpRouter({
  serverSend: async e164 => {
    await otpCall('request', { phone: e164 });
  },
  serverVerify: async (e164, code) => {
    const data = await otpCall('verify', { phone: e164, code });
    try {
      const cred = await signInWithCustomToken(getFirebaseAuth(), String(data.customToken));
      return cred.user.uid;
    } catch {
      throw new PhoneAuthError(SERVER_COPY.SIGN_IN_FAILED.text);
    }
  },
  firebaseSend: async e164 => {
    confirmation = null;
    nativePending = null;
    nativeSendFor = e164;
    const na = nativeAuthModule();
    if (na) {
      const id = await sendNativeCode(na, e164, 30000, read => {
        // Ignore a read for a number that is no longer the pending one (the person changed number meanwhile).
        if (nativeSendFor !== e164) return;
        nativePending = { e164, verificationId: read.verificationId, at: Date.now() };
        autoReadListeners.forEach(l => l(e164, read.code));
      });
      nativePending = { e164, verificationId: id, at: Date.now() };
      return;
    }
    // Last resort (no native module: Expo web, Expo Go): the JS SDK, which only accepts Firebase test numbers.
    const result = await signInWithPhoneNumber(getFirebaseAuth(), e164, placeholderVerifier());
    confirmation = { e164, result };
  },
  firebaseConfirm: async (e164, code) => {
    if (nativePending && nativePending.e164 === e164 && Date.now() - nativePending.at > NATIVE_ID_TTL_MS) nativePending = null;
    if (nativePending && nativePending.e164 === e164) {
      // A wrong code throws and keeps the verification id, so the person can type the code again.
      const cred = await signInWithCredential(getFirebaseAuth(), PhoneAuthProvider.credential(nativePending.verificationId, code));
      nativePending = null;
      nativeSendFor = null;
      return cred.user.uid;
    }
    if (!confirmation || confirmation.e164 !== e164) throw Object.assign(new Error('no code'), { code: 'auth/no-pending-code' });
    // A wrong code throws and keeps the confirmation, so the person can type the code again.
    const cred = await confirmation.result.confirm(code);
    confirmation = null;
    return cred.user.uid;
  },
});

const guard = createSendGuard();

/**
 * Sends the 6-digit code by SMS (shop route first; Firebase's own phone sign-in while the shop route is not set up).
 * Forgiving: a second tap while sending, or within 5 minutes of a send, does not send again ('reused'). When the
 * server says "too many requests" but a code went out in the last 10 minutes it returns 'already-sent' instead of
 * failing. resend: true is for "Resend code" after the countdown: a real new send.
 */
export function sendPhoneCode(e164: string, opts: { resend?: boolean } = {}): Promise<SendOutcome> {
  return guard.send(e164, () => router.send(e164), isThrottleError, opts);
}

/** True when a code really went out to this number in the last 10 minutes (so the code step makes sense). */
export const hasPendingCode = (e164: string): boolean => guard.hasPending(e164);

/** Seconds left of the resend countdown for this number (0 when none). */
export const resendWaitLeft = (e164: string): number => guard.resendWaitLeft(e164, resendSecondsFor(e164));

/** The resend countdown length: 60 s when Firebase sent the code, 30 s for the shop route. */
export const resendSecondsFor = (e164: string): number => (router.viaOf(e164) === 'firebase' ? RESEND_SECONDS_FIREBASE : RESEND_SECONDS_SHOP);

/** Checks the code and signs the phone's account in. Returns the Firebase uid. */
export async function signInWithPhoneCode(e164: string, code: string): Promise<string> {
  try {
    const uid = await router.confirm(e164, code);
    guard.forget(e164);
    return await resolvePartnerSession(uid);
  } catch (e) {
    if (e instanceof PhoneAuthError && e.restart) guard.forget(e164);
    throw e;
  }
}

/**
 * After a phone sign-in: asks the server whether this phone is linked to an email account. If so, the session becomes
 * that email account (custom token). If not, remembers the masked email of an application with this contact number.
 * Every failure is silent: the phone sign-in stands as it is today. Returns the uid of the session that is now active.
 */
async function resolvePartnerSession(uid: string): Promise<string> {
  try {
    const auth = getFirebaseAuth();
    const user = auth.currentUser;
    if (!user || user.uid !== uid) return uid;
    setExistingAccountHint(uid, null);
    const phoneIdToken = await user.getIdToken();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    let res: Response;
    try {
      res = await fetch(`${ENV.apiUrl.replace(/\/+$/, '')}/api/partner-link/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
        body: JSON.stringify({ role: 'vendor', phoneIdToken }),
        signal: ctrl?.signal,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    const out = parseSessionResponse(res.status, data);
    if (out.kind === 'linked') {
      const cred = await signInWithCustomToken(auth, out.customToken);
      return cred.user.uid;
    }
    if (out.kind === 'not-linked') setExistingAccountHint(uid, out.maskedEmail);
  } catch {
    // Never block sign-in.
  }
  return uid;
}

// Linking a number to the signed-in email account: the NATIVE SDK sends the SMS; only its verification id is kept (in
// memory). The server checks the typed code with Firebase itself, so the app never signs in with the phone credential.
const linkGuard = createSendGuard();
let linkSendFor: string | null = null;
let linkPending: { e164: string; verificationId: string; at: number } | null = null;

/** Sends the link code by SMS through the native SDK. Same forgiving outcomes as sendPhoneCode. */
export function sendLinkCode(e164: string, opts: { resend?: boolean } = {}): Promise<SendOutcome> {
  return linkGuard.send(
    e164,
    async () => {
      linkPending = null;
      linkSendFor = e164;
      const na = nativeAuthModule();
      if (!na) throw new PhoneAuthError(NOT_SWITCHED_ON);
      try {
        const id = await sendNativeCode(
          na,
          e164,
          30000,
          read => {
            if (linkSendFor !== e164) return;
            linkPending = { e164, verificationId: read.verificationId, at: Date.now() };
            autoReadListeners.forEach(l => l(e164, read.code));
          },
          !!opts.resend,
        );
        linkPending = { e164, verificationId: id, at: Date.now() };
      } catch (e) {
        throw e instanceof PhoneAuthError ? e : firebasePhoneError(e);
      }
    },
    isThrottleError,
    opts,
  );
}

export const hasPendingLinkCode = (e164: string): boolean => linkGuard.hasPending(e164);
export const linkResendWaitLeft = (e164: string): number => linkGuard.resendWaitLeft(e164, RESEND_SECONDS_FIREBASE);
export const LINK_RESEND_SECONDS = RESEND_SECONDS_FIREBASE;

/**
 * Attaches the phone number to the signed-in email account (POST /api/partner-link/link). The same store then opens
 * with that number too. Refused when another GlowVai account already uses the number.
 */
export async function linkPhoneWithCode(e164: string, code: string): Promise<void> {
  if (linkPending && linkPending.e164 === e164 && Date.now() - linkPending.at > NATIVE_ID_TTL_MS) linkPending = null;
  if (!linkPending || linkPending.e164 !== e164) throw new PhoneAuthError(LINK_COPY.CODE_EXPIRED, true, 'CODE_EXPIRED');
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new PhoneAuthError(LINK_COPY.GENERIC);
  let res: Response;
  try {
    const token = await user.getIdToken();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
    try {
      res = await fetch(`${ENV.apiUrl.replace(/\/+$/, '')}/api/partner-link/link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS, Authorization: `Bearer ${token}` },
        body: JSON.stringify({ role: 'vendor', sessionInfo: linkPending.verificationId, code }),
        signal: ctrl?.signal,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    throw new PhoneAuthError(LINK_COPY.OFFLINE);
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (!res.ok || data.ok !== true) {
    const copy = linkErrorCopy(res.status, typeof data.error === 'string' ? data.error : '');
    throw new PhoneAuthError(copy.text, copy.restart, typeof data.error === 'string' ? data.error : undefined);
  }
  linkPending = null;
  linkSendFor = null;
  linkGuard.forget(e164);
  try {
    await user.getIdToken(true);
  } catch {
    // The number is linked either way.
  }
}

/** Attaches an email + password to the signed-in (phone) account, and sends the verification link. */
export async function linkEmailPassword(email: string, password: string): Promise<void> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw Object.assign(new Error('signed out'), { code: 'auth/user-token-expired' });
  const cred = await linkWithCredential(user, EmailAuthProvider.credential(email.trim().toLowerCase(), password));
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // The account is linked; "Resend" is on the verify screen.
  }
  await cred.user.getIdToken(true);
}
