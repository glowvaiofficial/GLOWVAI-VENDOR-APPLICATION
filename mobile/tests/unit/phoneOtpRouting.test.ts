import test from 'node:test';
import assert from 'node:assert/strict';
import { PhoneAuthError, NOT_SWITCHED_ON, createOtpRouter, firebasePhoneError, type OtpSteps } from '../../src/features/onboarding/phoneOtpRouting';

const P = '+910000000000';

function rig(over: Partial<OtpSteps> = {}) {
  const calls: string[] = [];
  const steps: OtpSteps = {
    serverSend: async () => { calls.push('serverSend'); },
    serverVerify: async () => { calls.push('serverVerify'); return 'uid-server'; },
    firebaseSend: async () => { calls.push('firebaseSend'); },
    firebaseConfirm: async () => { calls.push('firebaseConfirm'); return 'uid-firebase'; },
    ...over,
  };
  return { calls, router: createOtpRouter(steps) };
}
const notConfigured = async () => { throw new PhoneAuthError('x', false, 'OTP_NOT_CONFIGURED'); };

test('shop route is used when it works', async () => {
  const { calls, router } = rig();
  await router.send(P);
  assert.equal(await router.confirm(P, '000000'), 'uid-server');
  assert.deepEqual(calls, ['serverSend', 'serverVerify']);
});

test('OTP_NOT_CONFIGURED falls back to Firebase for send and confirm', async () => {
  const { calls, router } = rig({ serverSend: notConfigured });
  await router.send(P);
  assert.equal(await router.confirm(P, '000000'), 'uid-firebase');
  assert.deepEqual(calls, ['firebaseSend', 'firebaseConfirm']);
});

test('other server errors do not fall back', async () => {
  const { calls, router } = rig({ serverSend: async () => { throw new PhoneAuthError('wait', false, 'COOLDOWN'); } });
  await assert.rejects(() => router.send(P), /wait/);
  assert.deepEqual(calls, []);
});

test('Firebase refusing a real number shows plain copy', async () => {
  const { router } = rig({
    serverSend: notConfigured,
    firebaseSend: async () => { throw Object.assign(new Error('boom'), { code: 'auth/invalid-app-credential' }); },
  });
  await assert.rejects(() => router.send(P), (e: PhoneAuthError) => e.message === NOT_SWITCHED_ON);
});

test('wrong Firebase code keeps the path; expired one restarts', async () => {
  let n = 0;
  const { router } = rig({
    serverSend: notConfigured,
    firebaseConfirm: async () => {
      n += 1;
      throw Object.assign(new Error('x'), { code: n === 1 ? 'auth/invalid-verification-code' : 'auth/code-expired' });
    },
  });
  await router.send(P);
  await assert.rejects(() => router.confirm(P, '1'), (e: PhoneAuthError) => !e.restart && /not right/.test(e.message));
  await assert.rejects(() => router.confirm(P, '1'), (e: PhoneAuthError) => e.restart);
});

test('error copy has no technical words', () => {
  for (const c of ['auth/captcha-check-failed', 'auth/operation-not-allowed', 'auth/whatever']) {
    assert.doesNotMatch(firebasePhoneError({ code: c }).message, /auth\/|firebase|captcha/i);
  }
});

test('Firebase too-many-requests is an honest throttle without a guessed wait', () => {
  const e = firebasePhoneError({ code: 'auth/too-many-requests' });
  assert.equal(e.throttled, true);
  assert.equal(e.retryAfterSeconds, undefined);
  assert.match(e.message, /Firebase is limiting new codes/);
  assert.match(e.message, /up to an hour/);
  assert.doesNotMatch(e.message, /try again in/i);
});

test('router remembers which path sent the code', async () => {
  const router = createOtpRouter({
    serverSend: async () => { throw new PhoneAuthError('off', false, 'OTP_NOT_CONFIGURED'); },
    serverVerify: async () => 'uid',
    firebaseSend: async () => undefined,
    firebaseConfirm: async () => 'uid',
  });
  assert.equal(router.viaOf('+910000000001'), null);
  await router.send('+910000000001');
  assert.equal(router.viaOf('+910000000001'), 'firebase');
  assert.equal(router.viaOf('+910000000002'), null);
});
