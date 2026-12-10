/**
 * A calm card for a failed load. Offline wording only when the phone really is offline
 * (rules in src/services/failureCopy.ts); otherwise a plain "try again".
 * File: mobile/src/features/money/LoadFailure.tsx
 */
import React from 'react';
import { useConnectionStatus } from '../../services/connection';
import { loadFailureCopy } from '../../services/failureCopy';
import { StateCard } from './ui';

export default function LoadFailure({ subject, message, onRetry }: { subject: string; message?: string; onRetry: () => void }) {
  const c = loadFailureCopy(useConnectionStatus(), subject, false, message);
  return <StateCard icon={c.offline ? 'cloud-offline-outline' : 'refresh-outline'} title={c.title} body={c.body} action={{ label: 'Retry', onPress: onRetry }} />;
}
