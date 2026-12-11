/** Calm note for a phone applicant whose contact number already belongs to a store application under an email account. */
import React from 'react';
import { Banner } from './kit';
import { existingAccountMessage } from './partnerLinkRules';
import { getExistingAccountHint } from './phoneAuth';

export function ExistingAccountBanner() {
  const masked = getExistingAccountHint();
  return masked ? <Banner tone="info" message={existingAccountMessage(masked)} /> : null;
}
