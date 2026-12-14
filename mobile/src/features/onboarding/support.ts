/**
 * Seller support contact shown on the application status screens.
 *
 * Set EXPO_PUBLIC_SELLER_SUPPORT_EMAIL and/or EXPO_PUBLIC_SELLER_SUPPORT_PHONE at build time.
 * The email defaults to the company mailbox when not set.
 * (Read with the static process.env form so Expo can inline the values.)
 */
export const SELLER_SUPPORT = {
  email: (process.env.EXPO_PUBLIC_SELLER_SUPPORT_EMAIL ?? 'glowvai.official@gmail.com').trim(),
  phone: (process.env.EXPO_PUBLIC_SELLER_SUPPORT_PHONE ?? '').trim(),
};

export const hasSellerSupport = () => !!(SELLER_SUPPORT.email || SELLER_SUPPORT.phone);
