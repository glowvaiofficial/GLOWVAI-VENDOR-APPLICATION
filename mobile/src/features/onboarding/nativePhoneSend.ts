/**
 * Sends the phone sign-in SMS through the NATIVE Firebase SDK (@react-native-firebase/auth). The native SDK proves the
 * app is genuine (Play Integrity / SafetyNet, from the package and SHA fingerprints registered in Firebase), which the
 * JS SDK cannot, so real numbers work. It only gives back a verification id; the code is then checked by the JS SDK the
 * rest of the app uses (PhoneAuthProvider.credential + signInWithCredential), so the person ends up in the one session
 * layer (src/services/session.ts). Pure logic with an injected module, so it is unit tested. Never logs a number or code.
 */

export type NativeSnapshot = { state: string; verificationId?: string | null; error?: { code?: string } | null };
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
export function sendNativeCode(na: () => NativeAuth, e164: string, timeoutMs = 30000): Promise<string> {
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
        .verifyPhoneNumber(e164, 60, false)
        .on(
          'state_changed',
          snap => {
            if ((snap.state === 'sent' || snap.state === 'verified') && snap.verificationId) finish(snap.verificationId);
            else if (snap.state === 'error') finish(null, codeOf(snap.error));
          },
          e => finish(null, codeOf(e)),
        );
    } catch (err) {
      finish(null, codeOf(err));
    }
    timer = setTimeout(() => finish(null, 'auth/network-request-failed'), timeoutMs);
  });
}
