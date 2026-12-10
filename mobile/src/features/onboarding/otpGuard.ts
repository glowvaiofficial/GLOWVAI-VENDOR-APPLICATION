/**
 * Forgiving "Send code" for phone sign-in. Pure logic (no React Native, no Firebase), unit tested.
 *
 * - One send at a time per number: a second tap while a send is running gets the same promise, never a second SMS.
 * - A code sent to the same number in the last 5 minutes is reused: tapping "Send code" again just reopens the code step.
 * - When the server or Firebase says "too many requests" and a code went out in the last 10 minutes, that code is
 *   almost certainly in the person's inbox, so they are taken to the code step instead of being shown a dead end.
 * Kept in memory only. Nothing here logs or stores a number or a code, and the number is only ever a map key.
 */

export const REUSE_WINDOW_MS = 5 * 60 * 1000;
export const NOTICE_WINDOW_MS = 10 * 60 * 1000;
/** Resend countdown: 30 s for the shop route, 60 s for Firebase (re-tapping extends Firebase's own block). */
export const RESEND_SECONDS_SHOP = 30;
export const RESEND_SECONDS_FIREBASE = 60;

/** Firebase gives no wait time with auth/too-many-requests, so the copy must not promise one. */
export const firebaseThrottleCopy = (): string =>
  'Firebase is limiting new codes for this number. Please don\u2019t tap again for a while (it can take up to an hour). If you already received an SMS, tap \u201cI already have a code\u201d.';

/** Calm hint on the code step while a send is pending or a code went out in the last 10 minutes. */
export const ARRIVAL_HINT = 'Your code can take a few minutes to arrive. Keep this screen open. Don\u2019t tap Resend.';

/** "in 45 s", "in 2 min"; "in about 5 minutes" when no wait time is known. */
export function formatRetryAfter(seconds?: number | null): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return 'in about 5 minutes';
  if (seconds < 60) return `in ${Math.ceil(seconds)} s`;
  return `in ${Math.ceil(seconds / 60)} min`;
}

/** Friendly copy when too many codes were requested and there is no earlier code to use. */
export const throttleCopy = (retryAfterSeconds?: number | null): string =>
  `Too many codes were requested for this number. Please try again ${formatRetryAfter(retryAfterSeconds)}. If you already got a code, tap \u201cI already have a code\u201d.`;

/** Friendly copy when too many codes were checked from this phone or network. */
export const checkThrottleCopy = (retryAfterSeconds?: number | null): string =>
  `Too many tries in a short time. Please try again ${formatRetryAfter(retryAfterSeconds)}.`;

export const alreadySentNotice = (masked: string): string => `We already sent a code to ${masked}. Enter it below.`;

/** "That code is not right. You have 2 tries left." (or a plain version when the count is unknown). */
export function wrongCodeCopy(triesLeft?: number | null): string {
  if (typeof triesLeft === 'number' && Number.isInteger(triesLeft) && triesLeft >= 0) {
    return `That code is not right. You have ${triesLeft} ${triesLeft === 1 ? 'try' : 'tries'} left.`;
  }
  return 'That code is not right. Check the SMS and try again.';
}

/** 'sent': a new code went out. 'reused': a recent code is still good. 'already-sent': throttled, but a recent code exists. */
export type SendOutcome = 'sent' | 'reused' | 'already-sent';

export function createSendGuard(now: () => number = Date.now) {
  const sentAt = new Map<string, number>();
  const inflight = new Map<string, Promise<SendOutcome>>();
  const recent = (e164: string, windowMs: number): boolean => {
    const t = sentAt.get(e164);
    return t !== undefined && now() - t < windowMs;
  };

  return {
    /**
     * doSend really sends. isThrottle says whether a thrown error means "too many requests". resend: true skips the
     * 5-minute reuse (the person asked for a new code after the countdown) but still uses the throttle fallback.
     */
    send(e164: string, doSend: () => Promise<void>, isThrottle: (e: unknown) => boolean, opts: { resend?: boolean } = {}): Promise<SendOutcome> {
      const running = inflight.get(e164);
      if (running) return running;
      if (!opts.resend && recent(e164, REUSE_WINDOW_MS)) return Promise.resolve('reused');
      const p = (async (): Promise<SendOutcome> => {
        try {
          await doSend();
          sentAt.set(e164, now());
          return 'sent';
        } catch (e) {
          if (isThrottle(e) && recent(e164, NOTICE_WINDOW_MS)) return 'already-sent';
          throw e;
        }
      })().finally(() => {
        inflight.delete(e164);
      });
      inflight.set(e164, p);
      return p;
    },
    /** True when a code was really sent to this number within the window (default: the 10-minute notice window). */
    hasPending: (e164: string, windowMs: number = NOTICE_WINDOW_MS): boolean => recent(e164, windowMs),
    /** True while a send to this number is running. */
    isSending: (e164: string): boolean => inflight.has(e164),
    /** Seconds left of the resend countdown for this number (0 when none). */
    resendWaitLeft(e164: string, totalSeconds: number): number {
      const t = sentAt.get(e164);
      if (t === undefined) return 0;
      return Math.max(0, Math.ceil(totalSeconds - (now() - t) / 1000));
    },
    /** Forget the number's last send (code used, expired, or the verification was dropped). */
    forget(e164?: string) {
      if (e164) sentAt.delete(e164);
      else sentAt.clear();
    },
  };
}
