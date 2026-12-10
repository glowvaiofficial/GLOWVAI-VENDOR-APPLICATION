/**
 * Sends the phone sign-in SMS through the NATIVE Firebase SDK (@react-native-firebase/auth). The native SDK proves the
 * app is genuine (Play Integrity / SafetyNet, from the package and SHA fingerprints registered in Firebase), which the
 * JS SDK cannot, so real numbers work. It only gives back a verification id; the code is then checked by the JS SDK the
 * rest of the app uses (PhoneAuthProvider.credential + signInWithCredential), so the person ends up in the one session
 * layer (src/services/session.ts). Pure logic with an injected module, so it is unit tested. Never logs a number or code.
 */

export type NativeSnapshot = { state: string; verificationId?: string | null; code?: string | null; error?: { code?: string } | null };

/** Longest SMS auto-retrieval wait Android allows (seconds). The verification id stays valid after it ends. */
export const NATIVE_TIMEOUT_SECONDS = 120;
/** How long the verification id is kept in memory so a manually typed late code still works. */
export const NATIVE_ID_TTL_MS = 10 * 60 * 1000;

/** What the native SDK read by itself (instant verification or Android SMS auto-retrieval). */
export type AutoRead = { verificationId: string; code: string };
export type NativeAuth = {
  verifyPhoneNumber(
    phone: string,
    timeoutSec?: number,
    forceResend?: boolean,
  ): { on(event: string, ok: (snap: NativeSnapshot) => void, bad?: (e: { code?: string }) => void): unknown };
};

/** The native Firebase auth module, or null when it is not in this build (Expo Go, web, unit tests). */
export function nativeAuthModule(): (() => NativeAuth) | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-firebase/auth') as { default?: () => NativeAuth };
    if (typeof mod.default !== 'function') return null;
    mod.default(); // throws when the native part is missing
    return mod.default;
  } catch {
    return null;
  }
}

const codeOf = (e: unknown): string => {
  const c = (e as { code?: unknown } | null)?.code;
  return typeof c === 'string' && c ? c : 'unknown';
};

/** Resolves with the verification id once Firebase says the SMS was sent; rejects with an error carrying a Firebase code. */
export function sendNativeCode(
  na: () => NativeAuth,
  e164: string,
  timeoutMs = 30000,
  onAutoRead?: (read: AutoRead) => void,
  forceResend = false,
): Promise<string> {
  return new Promise((resolve, reject) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (id: string | null, code = 'unknown') => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      if (id) resolve(id);
      else reject(Object.assign(new Error('native phone send failed'), { code }));
    };
    try {
      na()
        .verifyPhoneNumber(e164, NATIVE_TIMEOUT_SECONDS, forceResend)
        .on(
          'state_changed',
          snap => {
            if ((snap.state === 'sent' || snap.state === 'verified') && snap.verificationId) finish(snap.verificationId);
            else if (snap.state === 'error') finish(null, codeOf(snap.error));
            // The listener stays attached after the send resolves, so a late auto-read still arrives.
            if (snap.state === 'verified' && snap.verificationId && typeof snap.code === 'string' && /^\d{4,8}$/.test(snap.code)) {
              try {
                onAutoRead?.({ verificationId: snap.verificationId, code: snap.code });
              } catch {
                // The manual path still works.
              }
            }
          },
          e => finish(null, codeOf(e)),
        );
    } catch (err) {
      finish(null, codeOf(err));
    }
    timer = setTimeout(() => finish(null, 'auth/network-request-failed'), timeoutMs);
  });
}
