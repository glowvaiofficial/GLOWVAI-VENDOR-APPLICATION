/**
 * More than one store under one account is not available yet.
 * File: mobile/app/(vendor)/multi-store.tsx
 */
import React from 'react';
import ComingLater from '../../src/features/catalog/ComingLater';

export default function MultiStoreScreen() {
  return (
    <ComingLater
      title="Stores"
      heading="Managing several stores is not available yet"
      icon="storefront-outline"
      message="Each sign-in runs one store for now. Another store needs its own application."
      action={{ label: 'Go to Home', route: '/(vendor)/home' }}
    />
  );
}
