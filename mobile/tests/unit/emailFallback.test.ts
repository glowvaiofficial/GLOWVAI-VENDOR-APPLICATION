import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMAIL_FALLBACK_ENABLED, emailFallbackVisible } from '../../src/features/onboarding/emailFallback.ts';

test('the temporary email sign-in fallback is on and can be switched off by the flag', () => {
  assert.equal(EMAIL_FALLBACK_ENABLED, true);
  assert.equal(emailFallbackVisible(), true);
  assert.equal(emailFallbackVisible(false), false);
});
