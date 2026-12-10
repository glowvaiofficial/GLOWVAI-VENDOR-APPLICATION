/**
 * Pure copy rules for a failed load. "Showing saved data" and "You're offline" appear only when the phone really
 * has no connection to GlowVai (connection status stale/offline). While the phone is online a failed request is a
 * calm "try again" line, never an alarming banner.
 * File: mobile/src/services/failureCopy.ts
 */
export type ConnectionState = 'online' | 'stale' | 'offline';

export interface FailureCopy {
  title: string;
  /** Extra line, or undefined when the title says enough. */
  body?: string;
  /** True when the phone has no connection (so the cloud-offline icon fits). */
  offline: boolean;
}

/** `subject` is lower case, for example "your orders". `hasData` is true when saved data is on screen. */
export function loadFailureCopy(connection: ConnectionState, subject: string, hasData: boolean, serverMessage?: string): FailureCopy {
  if (connection === 'stale' || connection === 'offline') {
    return hasData
      ? { title: 'Showing saved data', body: 'You are offline. It updates when you are back online.', offline: true }
      : { title: "You're offline", body: `Connect to the internet to see ${subject}.`, offline: true };
  }
  return hasData
    ? { title: "Couldn't refresh just now", body: undefined, offline: false }
    : { title: `${subject.charAt(0).toUpperCase()}${subject.slice(1)} did not load`, body: serverMessage || 'Please try again in a moment.', offline: false };
}
