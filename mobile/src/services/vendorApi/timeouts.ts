// Pure timing rules for the vendor API client (no React Native imports, so the unit tests run in Node).
export const TIMEOUT_MS = 12_000;

/**
 * How long each try may take. A phone that has been quiet can hold a dead connection: the request goes out and nothing comes
 * back, so a try only gives up after the full timeout and a tap waits close to a minute over three tries. For calls that are
 * safe to repeat the first try is short (a healthy answer is well under a second), then longer.
 */
export const ATTEMPT_TIMEOUT_MS = [5_000, 8_000, 12_000] as const;
export const attemptTimeout = (canRetry: boolean, attempt: number): number => (canRetry ? ATTEMPT_TIMEOUT_MS[Math.min(Math.max(0, attempt), ATTEMPT_TIMEOUT_MS.length - 1)] : TIMEOUT_MS);
export const WARM_AFTER_MS = 45_000;
export const needsWarm = (lastOkAt: number, now: number): boolean => now - lastOkAt > WARM_AFTER_MS;

