/**
 * Turns on order-update push notifications for the vendor. Called only from the "Turn on order updates" button, never
 * on load. Steps: check the EAS project id, set up the Android channel, ask for permission, get the Expo push token and
 * send it to the server (POST /api/vendor/push-token with the vendor's Firebase ID token, as tokenType EXPO, or FCM when the build has no EAS project id).
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';

import { VendorApiError } from '../../services/vendorApi/http';
import { registerVendorPushToken } from '../../services/vendorApi/push';
import {
  easProjectIdFrom,
  isExpoPushToken,
  NEW_ORDER_CHANNEL,
  ORDER_UPDATES_CHANNEL,
  tokenRegistrationBody,
  type EnableOutcome,
} from './pushRules';

type NotificationsModule = typeof import('expo-notifications');
let cached: NotificationsModule | null | undefined;

/**
 * Loads expo-notifications on demand. An old native build without the module (or any load failure) returns null so no
 * screen ever crashes: callers treat null as "push not available on this build".
 */
async function loadNotifications(): Promise<NotificationsModule | null> {
  if (Platform.OS === 'web') return null;
  if (cached !== undefined) return cached;
  try {
    // require() inside try: a missing native module throws here, not when the screen loads.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('expo-notifications') as NotificationsModule;
    // Foreground pushes show as a banner.
    mod.setNotificationHandler({
      handleNotification: async () => ({ shouldShowAlert: true, shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) as any,
    });
    cached = mod;
  } catch {
    cached = null;
  }
  return cached;
}

export function resolveEasProjectId(): string | null {
  return easProjectIdFrom(Constants.expoConfig) ?? easProjectIdFrom(Constants.easConfig);
}

async function ensureAndroidChannel(Notifications: NotificationsModule): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ORDER_UPDATES_CHANNEL.id, {
    name: ORDER_UPDATES_CHANNEL.name,
    description: ORDER_UPDATES_CHANNEL.description,
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: ORDER_UPDATES_CHANNEL.lightColor,
  });
  await Notifications.setNotificationChannelAsync(NEW_ORDER_CHANNEL.id, {
    name: NEW_ORDER_CHANNEL.name,
    description: NEW_ORDER_CHANNEL.description,
    importance: Notifications.AndroidImportance.MAX,
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: [...NEW_ORDER_CHANNEL.vibrationPattern],
    lightColor: NEW_ORDER_CHANNEL.lightColor,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

export async function enableOrderUpdates(): Promise<EnableOutcome> {
  if (Platform.OS === 'web') return { kind: 'unsupported' };
  const Notifications = await loadNotifications();
  if (!Notifications) return { kind: 'unsupported' };
  const projectId = resolveEasProjectId();
  try {
    await ensureAndroidChannel(Notifications);
    const current = await Notifications.getPermissionsAsync();
    const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
    if (!permission.granted) return { kind: 'denied' };

    // On Android the phone's own Firebase token is delivered by the server directly; an Expo token needs a push key
    // that is not set up for this app, so it is only the fallback.
    if (Platform.OS === 'android') {
      try {
        const native = await Notifications.getDevicePushTokenAsync();
        if (typeof native.data === 'string' && native.data.length >= 20 && !native.data.startsWith('Expo')) {
          await registerVendorPushToken({ token: native.data, tokenType: 'FCM' });
          return { kind: 'registered' };
        }
      } catch (err) {
        if (err instanceof VendorApiError) throw err;
      }
    }
    if (!projectId) {
      // No EAS project id in this build: use the phone's own FCM token (the shop sends vendor offers to FCM tokens too).
      if (Platform.OS !== 'android') return { kind: 'not-set-up' };
      const native = await Notifications.getDevicePushTokenAsync();
      if (typeof native.data !== 'string' || native.data.length < 20) return { kind: 'not-set-up' };
      await registerVendorPushToken({ token: native.data, tokenType: 'FCM' });
      return { kind: 'registered' };
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!isExpoPushToken(token)) return { kind: 'failed', message: 'This device did not give a push token.' };

    await registerVendorPushToken(tokenRegistrationBody(token));
    return { kind: 'registered' };
  } catch (err) {
    // Simulators and some devices cannot get a push token. Server refusals carry the server's own wording.
    const message = err instanceof VendorApiError ? err.message : 'We could not turn on order updates. Please try again.';
    return { kind: 'failed', message };
  }
}
