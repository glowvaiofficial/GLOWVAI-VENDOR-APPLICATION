/**
 * Which way a phone code travels. The shop route (POST /api/auth/otp/request and /verify) is tried first. While the
 * server's SMS gateway is not set up it answers 503 OTP_NOT_CONFIGURED; the send then falls back to Firebase Auth's own
 * phone sign-in (JS SDK, placeholder verifier: works for the test numbers in the Firebase console only). The path that
 * sent a code is remembered in memory so the same path checks it. Pure logic with injected steps, so it is unit tested
 * without React Native. Nothing here logs or stores a number or a code.
 */

import { firebaseThrottleCopy, wrongCodeCopy } from './otpGuard';

export class PhoneAuthError extends Error {
  /** True when the code can no longer be checked and a new one must be requested. */
  restart: boolean;
  /** The server's error code (for example OTP_NOT_CONFIGURED), when there is one. */
  code?: string;
  /** True when the server or Firebase said "too many requests" (the screen then reuses a recent code if there is one). */
  throttled = false;
  /** Seconds to wait, when known. */
  retryAfterSeconds?: number;
  constructor(message: string, restart = false, code?: string) {
    super(message);
    this.restart = restart;
    this.code = code;
  }
}

/** A "too many requests" failure with friendly copy and a concrete wait. */
export function throttledError(message: string, retryAfterSeconds?: number): PhoneAuthError {
  const e = new PhoneAuthError(message, false, 'TOO_MANY_REQUESTS');
  e.throttled = true;
  e.retryAfterSeconds = retryAfterSeconds;
  return e;
}

export function isThrottleError(e: unknown): boolean {
  return (e as { throttled?: unknown } | null)?.throttled === true;
}

export const NOT_SWITCHED_ON = 'Phone sign-in is not switched on yet. Please try again later.';
const GENERIC = 'Something went wrong. Please try again.';
const OFFLINE = "Can't reach GlowVai. Check your internet and try again.";

/** Firebase error code from anything thrown ('' when none). */
export function firebaseErrorCode(e: unknown): string {
  const c = (e as { code?: unknown } | null)?.code;
  return typeof c === 'string' ? c : '';
}

/** Plain-language copy for a Firebase phone-auth failure. */
export function firebasePhoneError(e: unknown): PhoneAuthError {
  switch (firebaseErrorCode(e)) {
    case 'auth/invalid-app-credential':
    case 'auth/captcha-check-failed':
    case 'auth/operation-not-allowed':
    case 'app/not-configured':
      return new PhoneAuthError(NOT_SWITCHED_ON);
    case 'auth/invalid-phone-number':
    case 'auth/missing-phone-number':
      return new PhoneAuthError("That phone number doesn't look right. Check it and try again.");
    case 'auth/invalid-verification-code':
    case 'auth/missing-verification-code':
      return new PhoneAuthError(wrongCodeCopy());
    case 'auth/code-expired':
    case 'auth/session-expired':
    case 'auth/no-pending-code':
      return new PhoneAuthError('This code has expired. Request a new one.', true);
    case 'auth/too-many-requests':
      return throttledError(firebaseThrottleCopy());
    case 'auth/quota-exceeded':
      return new PhoneAuthError('We cannot send codes right now. Please try again in a little while.');
    case 'auth/network-request-failed':
      return new PhoneAuthError(OFFLINE);
    default: {
      // The short code lets support see which Firebase refusal this was (for example internal-error or unknown).
      const code = firebaseErrorCode(e).replace(/^auth\//, '');
      return new PhoneAuthError(code ? `Something went wrong (${code}). Please try again.` : GENERIC);
    }
  }
}

export type OtpSteps = {
  /** Shop route: send. Throws PhoneAuthError (code 'OTP_NOT_CONFIGURED' when the gateway is off). */
  serverSend(e164: string): Promise<void>;
  /** Shop route: check the code and sign in. Returns the uid. */
  serverVerify(e164: string, code: string): Promise<string>;
  /** Firebase JS fallback: send. Throws a Firebase error. */
  firebaseSend(e164: string): Promise<void>;
  /** Firebase JS fallback: check the code and sign in. Returns the uid. Throws a Firebase error. */
  firebaseConfirm(e164: string, code: string): Promise<string>;
};

export function createOtpRouter(steps: OtpSteps) {
  let sentVia: { e164: string; via: 'server' | 'firebase' } | null = null;

  return {
    async send(e164: string): Promise<void> {
      try {
        await steps.serverSend(e164);
        sentVia = { e164, via: 'server' };
        return;
      } catch (e) {
        if (!(e instanceof PhoneAuthError) || e.code !== 'OTP_NOT_CONFIGURED') throw e;
      }
      try {
        await steps.firebaseSend(e164);
        sentVia = { e164, via: 'firebase' };
      } catch (e) {
        sentVia = null;
        throw e instanceof PhoneAuthError ? e : firebasePhoneError(e);
      }
    },

    async confirm(e164: string, code: string): Promise<string> {
      if (sentVia && sentVia.e164 === e164 && sentVia.via === 'firebase') {
        try {
          const uid = await steps.firebaseConfirm(e164, code);
          sentVia = null;
          return uid;
        } catch (e) {
          const err = e instanceof PhoneAuthError ? e : firebasePhoneError(e);
          if (err.restart) sentVia = null;
          throw err;
        }
      }
      const uid = await steps.serverVerify(e164, code);
      sentVia = null;
      return uid;
    },

    /** Which path sent the last code to this number (null when none). */
    viaOf(e164: string): 'server' | 'firebase' | null {
      return sentVia && sentVia.e164 === e164 ? sentVia.via : null;
    },

    reset() {
      sentVia = null;
    },
  };
}
