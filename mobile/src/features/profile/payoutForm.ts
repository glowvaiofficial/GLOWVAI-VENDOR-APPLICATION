/** Checks for the payout form, so the vendor sees a clear message before anything is sent. The server checks again. */
export interface PayoutDraft {
  holderName: string;
  bankName: string;
  ifsc: string;
  accountNumber: string;
  upiVpa: string;
}

export const EMPTY_PAYOUT: PayoutDraft = { holderName: '', bankName: '', ifsc: '', accountNumber: '', upiVpa: '' };

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI = /^[\w.-]{2,}@[a-zA-Z]{2,}$/;

/** First problem found, or null when the draft can be sent. A bank account and/or a UPI ID is needed. */
export function payoutProblem(d: PayoutDraft): string | null {
  const bank = d.accountNumber.trim() !== '' || d.ifsc.trim() !== '' || d.bankName.trim() !== '';
  const upi = d.upiVpa.trim();
  if (d.holderName.trim().length < 2) return "Enter the account holder's name.";
  if (!bank && upi === '') return 'Add a bank account or a UPI ID so GlowVai can pay you.';
  if (upi !== '' && !UPI.test(upi)) return 'Enter a valid UPI ID (for example name@okhdfc).';
  if (bank) {
    if (d.bankName.trim().length < 2) return 'Enter the bank name.';
    if (!IFSC.test(d.ifsc.trim().toUpperCase())) return 'Enter a valid 11-character IFSC (for example HDFC0001234).';
    if (!/^\d{9,18}$/.test(d.accountNumber.replace(/[\s-]/g, ''))) return 'Enter your account number (9 to 18 digits).';
  }
  return null;
}

/** The request body: only the fields that were filled in. */
export function payoutBody(d: PayoutDraft) {
  const bank = d.accountNumber.trim() !== '' || d.ifsc.trim() !== '' || d.bankName.trim() !== '';
  return {
    holderName: d.holderName.trim(),
    ...(bank ? { bankName: d.bankName.trim(), ifsc: d.ifsc.trim().toUpperCase(), accountNumber: d.accountNumber.replace(/[\s-]/g, '') } : {}),
    ...(d.upiVpa.trim() ? { upiVpa: d.upiVpa.trim() } : {}),
  };
}
