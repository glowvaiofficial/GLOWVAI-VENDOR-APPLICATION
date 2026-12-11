/**
 * Pure rules for linking a phone number to an email account (server routes /api/partner-link/link and /session).
 * No React Native or Firebase imports, so it is unit tested. Never logs or stores a number or a code.
 */

export const LINK_COPY = {
  CODE_WRONG: 'That code is not right. Check it and try again.',
  CODE_EXPIRED: 'That code has expired. Send a new one.',
  PHONE_LINKED_ELSEWHERE: 'This number is already linked to another GlowVai account. Contact support.',
  TOO_MANY_REQUESTS: 'Too many tries. Please wait a little and try again.',
  GENERIC: 'We could not link this number. Please try again.',
  OFFLINE: "Can't reach GlowVai. Check your internet and try again.",
  SUCCESS: 'Number linked. You can now sign in with this number.',
} as const;

/** Plain copy for a failed link call, from the HTTP status and the server's "error" field. */
export function linkErrorCopy(status: number, errorCode: string): { text: string; restart: boolean } {
  if (status === 429 || errorCode === 'TOO_MANY_REQUESTS') return { text: LINK_COPY.TOO_MANY_REQUESTS, restart: false };
  switch (errorCode) {
    case 'CODE_WRONG':
    case 'INVALID_CODE':
      return { text: LINK_COPY.CODE_WRONG, restart: false };
    case 'CODE_EXPIRED':
      return { text: LINK_COPY.CODE_EXPIRED, restart: true };
    case 'PHONE_LINKED_ELSEWHERE':
      return { text: LINK_COPY.PHONE_LINKED_ELSEWHERE, restart: false };
    default:
      return { text: LINK_COPY.GENERIC, restart: false };
  }
}

export type SessionOutcome =
  | { kind: 'linked'; customToken: string }
  | { kind: 'not-linked'; maskedEmail: string | null }
  | { kind: 'none' };

/** Reads the /session reply. Anything unexpected is 'none' (the caller then keeps today's behaviour). */
export function parseSessionResponse(status: number, data: unknown): SessionOutcome {
  if (status < 200 || status >= 300 || !data || typeof data !== 'object') return { kind: 'none' };
  const d = data as { ok?: unknown; linked?: unknown; customToken?: unknown; existingAccount?: { maskedEmail?: unknown } | null };
  if (d.ok !== true) return { kind: 'none' };
  if (d.linked === true) {
    return typeof d.customToken === 'string' && d.customToken ? { kind: 'linked', customToken: d.customToken } : { kind: 'none' };
  }
  if (d.linked === false) {
    const m = d.existingAccount && typeof d.existingAccount.maskedEmail === 'string' ? d.existingAccount.maskedEmail.trim() : '';
    return { kind: 'not-linked', maskedEmail: m && m.length <= 120 ? m : null };
  }
  return { kind: 'none' };
}

// The masked email of an account that already holds this phone applicant's contact number, kept per Firebase uid.
let hint: { uid: string; maskedEmail: string } | null = null;

export function setExistingAccountHint(uid: string, maskedEmail: string | null): void {
  hint = maskedEmail ? { uid, maskedEmail } : null;
}

/** The masked email for this signed-in uid, or null (a hint never shows for a different account). */
export function existingAccountHintFor(uid: string | null | undefined): string | null {
  return hint && uid && hint.uid === uid ? hint.maskedEmail : null;
}

export const existingAccountMessage = (maskedEmail: string): string =>
  `We found an account with this number (${maskedEmail}). To use it, sign out, sign in with that email once, then open Profile > Sign-in and security and link this number.`;
