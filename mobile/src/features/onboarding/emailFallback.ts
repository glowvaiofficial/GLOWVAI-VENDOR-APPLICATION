/**
 * temporary: remove when SMS sign-in is reliable.
 * One switch for the "Sign in with email instead" link on the sign-in screen. Set to false (or delete this file and
 * the block in app/(auth)/login.tsx) to bring back phone-only sign-in.
 */
export const EMAIL_FALLBACK_ENABLED = true;

/** Whether the email form may be shown: the flag must be on. */
export const emailFallbackVisible = (enabled: boolean = EMAIL_FALLBACK_ENABLED): boolean => enabled === true;
