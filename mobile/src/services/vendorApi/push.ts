/**
 * Push token registration for the vendor app: POST /api/vendor/push-token with the vendor's Firebase ID token.
 * The body is { token, tokenType: 'EXPO' } for an Expo push token, or { token, tokenType: 'FCM' } for the phone's own FCM token.
 */
import { Platform } from 'react-native';
import { vendorFetch } from './http';

export interface PushTokenResult {
  ok: true;
  maxDevices?: number;
}

export function registerVendorPushToken(body: { token: string; tokenType: 'EXPO' | 'FCM' }): Promise<PushTokenResult> {
  // The server requires the platform with every token.
  const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'web' ? 'web' : 'android';
  return vendorFetch<PushTokenResult>('/api/vendor/push-token', { method: 'POST', body: { ...body, platform } });
}
